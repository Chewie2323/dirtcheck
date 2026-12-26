import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { analyzeDeal, analyzeIntake } from "./analyze";
import { buildBuyBox, compareExits } from "./buybox/engine";
import { autoMapHeaders, compsFromTable, parseCsv, parseSaleDate } from "./comps/csv";
import { curationFromForm, splitCuratedComps } from "./comps/curation";
import { defaultProvider } from "./features";
import { verifyComps } from "./comps/verify";
import { DEFAULT_SETTINGS } from "./settings";
import type { DealIntake, LandComp } from "./types";

const asOf = new Date("2026-11-05T12:00:00Z");

const subject: DealIntake = {
  address: "100 County Road 9, Example, TX 75001",
  apn: "000-000999-00",
  county: "Example",
  state: "TX",
  acres: 5,
  exitStrategy: "wholesale",
  roadAccess: "dirt",
  power: true,
  water: true,
  sewer: true,
  flood: "none",
  floodPct: 0,
  zoning: "AG",
  hoa: "no",
  backTaxes: 0,
  liens: 0,
  mortgage: 0,
  askingPrice: 20000,
  timeline: "",
  whySelling: "",
  ownerType: "person",
  survey: "yes",
  clearTitle: "yes",
  provider: "manual",
};

function sale(partial: Partial<LandComp> & Pick<LandComp, "id" | "acres" | "salePrice">): LandComp {
  return {
    address: `${partial.id} Road, Example, TX`,
    county: "Example",
    state: "TX",
    saleDate: "2026-08-01",
    distanceMiles: 2,
    roadAccess: "dirt",
    floodShare: 0,
    utilitiesNote: "User-imported",
    source: "user-imported",
    armLength: true,
    hasHouse: false,
    bundle: false,
    distress: false,
    ...partial,
  };
}

const FOUR_SALES: LandComp[] = [
  sale({ id: "a", acres: 4.6, salePrice: 46000, distanceMiles: 1.2 }),
  sale({ id: "b", acres: 5.1, salePrice: 53550, distanceMiles: 1.8 }),
  sale({ id: "c", acres: 5.4, salePrice: 59400, distanceMiles: 2.4 }),
  sale({ id: "d", acres: 4.8, salePrice: 50400, distanceMiles: 2.9 }),
];

describe("CSV comp parsing and mapping", () => {
  it("auto-maps forgiving, case-insensitive headers from common exports", () => {
    const csv = `Property Address,APN,Lot Size,Sold Price,Sale Date,Distance Miles,Road Access,Flood %,Status
12 Oak Rd,11-22,4.5,"$45,000",08/01/2026,1.4,Dirt,10,Vacant
`;
    const table = parseCsv(csv);
    const mapping = autoMapHeaders(table.headers);
    assert.equal(table.headers[0], "Property Address");
    assert.equal(mapping.address, 0);
    assert.equal(mapping.apn, 1);
    assert.equal(mapping.acres, 2);
    assert.equal(mapping.salePrice, 3);
    assert.equal(mapping.saleDate, 4);
    assert.equal(mapping.distanceMiles, 5);
    assert.equal(mapping.roadAccess, 6);
    assert.equal(mapping.floodPct, 7);
    assert.equal(mapping.notes, 8);

    const { comps, errors } = compsFromTable(table, mapping, {
      county: "Example",
      state: "TX",
      roadAccess: "paved",
    });
    assert.deepEqual(errors, []);
    assert.equal(comps.length, 1);
    assert.equal(comps[0].acres, 4.5);
    assert.equal(comps[0].salePrice, 45000);
    assert.equal(comps[0].saleDate, "2026-08-01");
    assert.equal(comps[0].roadAccess, "dirt");
    assert.equal(comps[0].floodShare, 0.1);
    assert.equal(comps[0].source, "user-imported");
  });

  it("honors a column override and reads ISO dates", () => {
    const table = parseCsv("colA,colB,colC,colD\n9 Pine,3.2,32000,2026-07-15\n");
    const { comps } = compsFromTable(
      table,
      { address: 0, acres: 1, salePrice: 2, saleDate: 3 },
      { county: "Example", state: "TX", roadAccess: "paved" },
    );
    assert.equal(comps[0].address, "9 Pine");
    assert.equal(comps[0].saleDate, "2026-07-15");
    assert.equal(parseSaleDate("7/4/26"), "2026-07-04");
  });

  it("converts square-foot lot size when the header says sqft", () => {
    const table = parseCsv("Address,Lot SqFt,Sale Price,Sale Date\n1 Lot,87120,20000,2026-01-01\n");
    const mapping = autoMapHeaders(table.headers);
    const { comps } = compsFromTable(table, mapping, { county: "Example", state: "TX", roadAccess: "paved" });
    assert.ok(Math.abs(comps[0].acres - 2) < 0.001);
  });
});

describe("manual comp underwriting", () => {
  it("defaults to Manual / CSV when Land Portal is not configured", () => {
    const previous = process.env.LAND_PORTAL_API_KEY;
    delete process.env.LAND_PORTAL_API_KEY;
    try {
      assert.equal(defaultProvider(), "manual");
    } finally {
      if (previous === undefined) delete process.env.LAND_PORTAL_API_KEY;
      else process.env.LAND_PORTAL_API_KEY = previous;
    }
  });

  it("runs user-imported comps through verification and the buy box", async () => {
    const result = await analyzeIntake(subject, DEFAULT_SETTINGS, asOf, { comps: FOUR_SALES });
    assert.equal(result.kind, "report");
    if (result.kind !== "report") return;
    assert.equal(result.provider, "manual");
    assert.equal(result.synthetic, false);
    assert.equal(result.kept.length, 4);
    assert.ok(result.kept.every((comp) => comp.source === "user-imported"));
    assert.ok(result.parcelNotes.some((note) => note.toLowerCase().includes("user-imported")));
    assert.ok((result.math.marketValue ?? 0) > 0);
    assert.equal(result.withheld, false);
    assert.ok((result.offer.walkAway ?? 0) > 0);
  });

  it("never labels manual comps as synthetic demo data", async () => {
    const outcome = await analyzeDeal(subject, DEFAULT_SETTINGS, asOf, { comps: FOUR_SALES });
    assert.equal(outcome.analysis.kind, "report");
    if (outcome.analysis.kind !== "report") return;
    assert.equal(outcome.analysis.synthetic, false);
    assert.ok(outcome.comps.every((comp) => comp.source === "user-imported"));
  });
});

describe("comp include/exclude re-underwriting", () => {
  it("drops excluded comps from the verified set and changes the offer", async () => {
    const baseline = await analyzeIntake(subject, DEFAULT_SETTINGS, asOf, { comps: FOUR_SALES });
    const excluded = await analyzeIntake(subject, DEFAULT_SETTINGS, asOf, {
      comps: FOUR_SALES,
      curation: {
        excluded: {
          c: { reason: "Too far from the road type" },
          d: { reason: "Buyer was a neighbor" },
        },
      },
    });
    assert.equal(baseline.kind, "report");
    assert.equal(excluded.kind, "report");
    if (baseline.kind !== "report" || excluded.kind !== "report") return;
    assert.equal(baseline.kept.length, 4);
    assert.equal(excluded.kept.length, 2);
    assert.ok(excluded.rejected.some((comp) => comp.id === "c" && comp.reasons.some((reason) => reason.includes("Excluded by reviewer"))));
    assert.equal(excluded.withheld, true);
    assert.equal(excluded.offer.walkAway, null);
    assert.notEqual(excluded.math.marketValue, baseline.math.marketValue);
  });

  it("keeps a newly added comp included when it was not on the curation form", () => {
    const form = new FormData();
    form.set("include:a", "on");
    form.set("excludeReason:a", "");
    form.set("excludeReason:b", "Neighbor sale");
    form.set("include:c", "on");
    form.set("excludeReason:c", "");
    form.set("include:d", "on");
    form.set("excludeReason:d", "");
    const added = sale({ id: "new", acres: 5, salePrice: 52000 });
    const curation = curationFromForm(form, [...FOUR_SALES, added]);
    assert.equal(curation.excluded.a, undefined);
    assert.equal(curation.excluded.b?.reason, "Neighbor sale");
    assert.equal(curation.excluded.c, undefined);
    assert.equal(curation.excluded.d, undefined);
    assert.equal(curation.excluded.new, undefined);
  });

  it("splits curated comps before verification", () => {
    const { included, excluded } = splitCuratedComps(FOUR_SALES, { excluded: { a: { reason: "Improved" } } });
    assert.equal(included.length, 3);
    assert.equal(excluded[0].id, "a");
    const verified = verifyComps({
      subject: { county: "Example", state: "TX", acres: 5, roadAccess: "dirt" },
      comps: included,
      settings: DEFAULT_SETTINGS,
      asOf,
    });
    assert.equal(verified.kept.length, 3);
  });
});

describe("all-4-exits calculations", () => {
  it("computes wholesale, retail flip, seller finance, and subdivide from workspace factors", async () => {
    const result = await analyzeIntake(subject, DEFAULT_SETTINGS, asOf, { comps: FOUR_SALES });
    assert.equal(result.kind, "report");
    if (result.kind !== "report") return;
    const exits = compareExits(result);
    assert.deepEqual(
      exits.map((exit) => exit.strategy),
      ["wholesale", "retail_flip", "seller_finance", "subdivide"],
    );
    assert.equal(exits[0].exitFactor, 0.5);
    assert.equal(exits[1].exitFactor, 0.6);
    assert.equal(exits[2].exitFactor, 0.75);
    assert.equal(exits[3].exitFactor, 0.55);
    const market = result.math.marketValue ?? 0;
    assert.equal(exits[0].exitValue, Math.round(market * 0.5));
    assert.equal(exits[2].exitValue, Math.round(market * 0.75));
    assert.ok((exits[2].walkAway ?? 0) > (exits[0].walkAway ?? 0));
    assert.equal(result.exits.length, 4);
    assert.equal(result.math.exitFactor, 0.5);
    for (const exit of exits) {
      assert.equal(exit.minProfit, 3000);
      if (exit.walkAway != null && exit.target != null && exit.afterCosts != null) {
        assert.equal(exit.estimatedProfit, Math.round(exit.afterCosts - exit.target));
      }
    }
  });

  it("keeps the Coshocton wholesale offer when all four exits are added", async () => {
    const { SAMPLE_PARCELS } = await import("./samples");
    const result = await analyzeIntake(SAMPLE_PARCELS[0].intake, DEFAULT_SETTINGS, asOf);
    assert.equal(result.kind, "report");
    if (result.kind !== "report") return;
    assert.equal(result.math.walkAway, 12850);
    assert.equal(result.math.target, 10923);
    const wholesale = result.exits.find((exit) => exit.strategy === "wholesale");
    assert.equal(wholesale?.walkAway, 12850);
    assert.equal(wholesale?.target, 10923);
  });

  it("rebuilds a comparison for a report that has no exits array yet", () => {
    const verified = verifyComps({
      subject: { county: "Example", state: "TX", acres: 5, roadAccess: "dirt" },
      comps: FOUR_SALES,
      settings: DEFAULT_SETTINGS,
      asOf,
    });
    const report = buildBuyBox({
      intake: subject,
      parcel: { address: subject.address, apn: subject.apn, county: "Example", state: "TX", acres: 5, notes: [] },
      synthetic: false,
      providerNotes: [],
      verified,
      settings: DEFAULT_SETTINGS,
      asOf,
      provider: "manual",
    });
    const rebuilt = compareExits({ ...report, exits: [] });
    assert.equal(rebuilt.length, 4);
    assert.equal(rebuilt[0].exitFactor, DEFAULT_SETTINGS.exitFactors.wholesale);
  });
});

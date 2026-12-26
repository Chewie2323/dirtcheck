import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseParcelCsv, SAMPLE_PARCELS_CSV } from "./batch/parcels";
import { compsForParcel, parseCountyCompsCsv, screenParcels, screenedParcelsToCsv } from "./batch/screen";
import { SAMPLE_COMPS_CSV } from "./comps/csv";
import {
  dealsToCsv,
  filterDeals,
  normalizePipelineStatus,
  parseDealFilters,
  pipelineSummary,
  sortDeals,
  spreadVsOffer,
  type DealListRow,
} from "./pipeline";
import { DEFAULT_SETTINGS } from "./settings";

function deal(partial: Partial<DealListRow> & Pick<DealListRow, "id" | "address">): DealListRow {
  return {
    apn: "",
    county: "Example",
    state: "TX",
    acres: 5,
    exitStrategy: "wholesale",
    targetOffer: 10000,
    walkAwayOffer: 12000,
    confidence: "medium",
    status: "underwritten",
    notes: "",
    sellerAskingPrice: 15000,
    marketValue: 40000,
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...partial,
  };
}

const ROWS: DealListRow[] = [
  deal({
    id: "a",
    address: "100 County Road 9, Example, TX",
    apn: "000-1",
    status: "underwritten",
    confidence: "high",
    acres: 5,
    targetOffer: 20000,
    updatedAt: new Date("2026-12-03T00:00:00Z"),
  }),
  deal({
    id: "b",
    address: "200 Ranch Road, Other, TX",
    apn: "000-2",
    county: "Other",
    status: "offer_sent",
    confidence: "low",
    acres: 12,
    targetOffer: 8000,
    exitStrategy: "retail_flip",
    notes: "called Tuesday",
    updatedAt: new Date("2026-12-02T00:00:00Z"),
  }),
  deal({
    id: "c",
    address: "15 Creek Bottom, Example, TX",
    apn: "000-3",
    status: "passed",
    confidence: "medium",
    acres: 8,
    targetOffer: 5000,
    state: "TX",
    updatedAt: new Date("2026-12-04T00:00:00Z"),
  }),
];

describe("seller asking spread math", () => {
  it("returns asking minus the offer, and null when either side is missing", () => {
    assert.equal(spreadVsOffer(18000, 10923), 7077);
    assert.equal(spreadVsOffer(10000, 12000), -2000);
    assert.equal(spreadVsOffer(null, 12000), null);
    assert.equal(spreadVsOffer(18000, null), null);
  });
});

describe("deal pipeline filtering, sorting, and CSV export", () => {
  it("maps legacy analysis statuses onto the pipeline", () => {
    assert.equal(normalizePipelineStatus("ready"), "underwritten");
    assert.equal(normalizePipelineStatus("stub"), "new");
    assert.equal(normalizePipelineStatus("offer_sent"), "offer_sent");
  });

  it("searches address, APN, county, and state, then filters and sorts", () => {
    const searched = filterDeals(ROWS, parseDealFilters({ q: "ranch" }));
    assert.deepEqual(searched.map((row) => row.id), ["b"]);
    const byApn = filterDeals(ROWS, parseDealFilters({ q: "000-3" }));
    assert.deepEqual(byApn.map((row) => row.id), ["c"]);
    const byCounty = filterDeals(ROWS, parseDealFilters({ county: "Other" }));
    assert.deepEqual(byCounty.map((row) => row.id), ["b"]);
    const byStatus = filterDeals(ROWS, parseDealFilters({ status: "passed" }));
    assert.deepEqual(byStatus.map((row) => row.id), ["c"]);
    const byConfidence = filterDeals(ROWS, parseDealFilters({ confidence: "high" }));
    assert.deepEqual(byConfidence.map((row) => row.id), ["a"]);
    const byExit = filterDeals(ROWS, parseDealFilters({ exit: "retail_flip" }));
    assert.deepEqual(byExit.map((row) => row.id), ["b"]);

    assert.deepEqual(sortDeals(ROWS, "updated").map((row) => row.id), ["c", "a", "b"]);
    assert.deepEqual(sortDeals(ROWS, "target").map((row) => row.id), ["a", "b", "c"]);
    assert.deepEqual(sortDeals(ROWS, "acres").map((row) => row.id), ["b", "c", "a"]);
    assert.deepEqual(sortDeals(ROWS, "confidence").map((row) => row.id), ["a", "c", "b"]);
  });

  it("summarizes pipeline counts and target offer volume", () => {
    const summary = pipelineSummary(ROWS);
    assert.equal(summary.total, 3);
    assert.equal(summary.byStatus.underwritten, 1);
    assert.equal(summary.byStatus.offer_sent, 1);
    assert.equal(summary.byStatus.passed, 1);
    assert.equal(summary.targetOfferVolume, 33000);
  });

  it("exports the filtered deals with underwriting columns", () => {
    const csv = dealsToCsv(filterDeals(ROWS, parseDealFilters({ status: "offer_sent" })));
    const [header, row] = csv.trim().split("\n");
    assert.match(header, /address,apn,county,state,acres,status,primaryExit,marketValue,targetOffer,walkAway,sellerAsking,spreadVsTarget,confidence,updatedDate,notes/);
    assert.match(row, /200 Ranch Road/);
    assert.match(row, /offer_sent/);
    assert.match(row, /called Tuesday/);
    assert.equal(csv.trim().split("\n").length, 2);
  });
});

describe("batch CSV parcel screening", () => {
  it("auto-maps forgiving parcel headers and keeps baseline $/acre labeled", () => {
    const parsed = parseParcelCsv(`Property Address,APN,County,ST,Lot Size,Road Access,Flood %,Back Taxes,Seller Asking,Baseline $/acre
1800 Example Road,000-000201-00,Example,TX,2.8,dirt,5,0,"$18,000",10500
`);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.parcels.length, 1);
    assert.equal(parsed.parcels[0].acres, 2.8);
    assert.equal(parsed.parcels[0].askingPrice, 18000);
    assert.equal(parsed.parcels[0].baselinePpa, 10500);
    assert.equal(parsed.parcels[0].state, "TX");
  });

  it("matches uploaded comps by county/state and does not invent comps for unmatched rows", async () => {
    const parcels = parseParcelCsv(SAMPLE_PARCELS_CSV).parcels;
    const comps = parseCountyCompsCsv(SAMPLE_COMPS_CSV, { county: "Example", state: "TX" }).comps;
    assert.ok(comps.length >= 3);
    const example = parcels.find((parcel) => parcel.county === "Example");
    const other = parcels.find((parcel) => parcel.county === "Other");
    assert.ok(example && other);
    assert.ok(compsForParcel(comps, example!).length >= 3);
    assert.equal(compsForParcel(comps, other!).length, 0);

    const results = await screenParcels(parcels, comps, DEFAULT_SETTINGS, new Date("2026-11-05T12:00:00Z"));
    const matched = results.find((row) => row.parcel.county === "Example" && row.parcel.baselinePpa == null);
    const unmatched = results.find((row) => row.parcel.county === "Other");
    const baseline = results.find((row) => row.parcel.baselinePpa != null && row.parcel.county === "Example");
    const baselineOnly = results.find((row) => row.parcel.county === "Nowhere");
    assert.ok(matched);
    assert.equal(matched?.source, "comps");
    assert.ok((matched?.matchedCompCount ?? 0) >= 3);
    assert.ok(matched?.analysis.kind === "report" && matched.analysis.synthetic === false);

    assert.ok(unmatched);
    assert.equal(unmatched?.source, "none");
    assert.equal(unmatched?.comps.length, 0);
    assert.equal(unmatched?.targetOffer, null);
    assert.ok(unmatched?.flags.some((flag) => /did not invent|no matching/i.test(flag)));

    assert.ok(baseline);
    // Matching comps win over a baseline when both are present.
    assert.equal(baseline?.source, "comps");
    assert.ok(baselineOnly);
    assert.equal(baselineOnly?.source, "baseline");
    assert.match(baselineOnly?.sourceLabel ?? "", /not verified comps/);
    assert.equal(baselineOnly?.comps.length, 0);
  });

  it("uses a labeled baseline $/acre when no comps match, and never fabricates sales", async () => {
    const parcels = parseParcelCsv(`address,apn,county,state,acres,roadAccess,floodPct,backTaxes,askingPrice,baselinePpa
9 Baseline Road,000-9,Nowhere,TX,5,dirt,0,0,20000,10000
`).parcels;
    const results = await screenParcels(parcels, [], DEFAULT_SETTINGS, new Date("2026-11-05T12:00:00Z"));
    assert.equal(results[0].source, "baseline");
    assert.match(results[0].sourceLabel, /Baseline/);
    assert.match(results[0].sourceLabel, /not verified comps/);
    assert.equal(results[0].comps.length, 0);
    assert.ok((results[0].marketValue ?? 0) > 0);
    assert.equal(results[0].confidence, "low");
    assert.equal(results[0].spreadVsTarget, spreadVsOffer(20000, results[0].targetOffer));
    const csv = screenedParcelsToCsv(results);
    assert.match(csv, /9 Baseline Road/);
    assert.match(csv, /not verified comps/);
  });
});

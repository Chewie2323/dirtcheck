import { analyzeDeal, type StoredAnalysis } from "../analyze";
import { buildBuyBoxFromBaseline, type BuyBoxReport } from "../buybox/engine";
import { autoMapHeaders, compsFromTable, parseCsv } from "../comps/csv";
import { spreadVsOffer } from "../pipeline";
import type { OrgSettings } from "../settings";
import { normCounty } from "../stats";
import type { LandComp } from "../types";
import { intakeFromParcel, type ParcelLead } from "./parcels";

export type ScreenValueSource = "comps" | "baseline" | "none";

export interface ScreenedParcel {
  parcel: ParcelLead;
  source: ScreenValueSource;
  sourceLabel: string;
  matchedCompCount: number;
  marketValue: number | null;
  targetOffer: number | null;
  walkAwayOffer: number | null;
  spreadVsTarget: number | null;
  spreadVsWalkAway: number | null;
  confidence: string | null;
  flags: string[];
  withheld: boolean;
  passing: boolean;
  analysis: StoredAnalysis;
  comps: LandComp[];
}

export interface CompWithFips extends LandComp {
  fips?: string;
}

function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function parseCountyCompsCsv(
  text: string,
  fallback: { county: string; state: string },
): { comps: CompWithFips[]; errors: string[] } {
  const table = parseCsv(text);
  const mapping = autoMapHeaders(table.headers);
  const parsed = compsFromTable(table, mapping, {
    county: fallback.county,
    state: fallback.state,
    roadAccess: "dirt",
  });
  const fipsIndex = table.headers.findIndex((header) => {
    const key = headerKey(header);
    return key === "fips" || key === "fipscode" || key === "countyfips";
  });
  const apnIndex = mapping.apn;
  const addressIndex = mapping.address;
  const comps: CompWithFips[] = parsed.comps.map((comp) => {
    if (fipsIndex < 0) return { ...comp };
    const match = table.rows.find((row) => {
      const apn = apnIndex != null ? (row[apnIndex] ?? "").trim() : "";
      const address = addressIndex != null ? (row[addressIndex] ?? "").trim() : "";
      return (apn && comp.id.includes(apn.replace(/[^a-zA-Z0-9]/g, ""))) || (address && comp.address === address);
    });
    const rawFips = (match?.[fipsIndex] ?? "").replace(/\D/g, "").slice(0, 5);
    return rawFips ? { ...comp, fips: rawFips } : { ...comp };
  });
  return { comps, errors: parsed.errors };
}

export function compsForParcel(comps: CompWithFips[], parcel: ParcelLead): CompWithFips[] {
  return comps.filter((comp) => {
    if (parcel.fips && comp.fips) return parcel.fips === comp.fips;
    if (parcel.state && comp.state && parcel.state.toUpperCase() !== comp.state.toUpperCase()) return false;
    if (parcel.county && comp.county && normCounty(parcel.county) !== normCounty(comp.county)) return false;
    return true;
  });
}

function flagsFromReport(analysis: StoredAnalysis): string[] {
  if (analysis.kind === "stub") return [analysis.stub.message];
  return analysis.flags.map((flag) => flag.text);
}

function isPassing(input: {
  withheld: boolean;
  targetOffer: number | null;
  walkAwayOffer: number | null;
  askingPrice: number | null;
}): boolean {
  if (input.withheld || input.targetOffer == null) return false;
  if (input.askingPrice != null && input.walkAwayOffer != null && input.askingPrice > input.walkAwayOffer) {
    return false;
  }
  return true;
}

export async function screenParcel(
  parcel: ParcelLead,
  comps: CompWithFips[],
  settings: OrgSettings,
  asOf = new Date(),
): Promise<ScreenedParcel> {
  const intake = intakeFromParcel(parcel);
  const matched = compsForParcel(comps, parcel);

  if (matched.length > 0) {
    const outcome = await analyzeDeal(intake, settings, asOf, { comps: matched });
    const analysis = outcome.analysis;
    const report = analysis.kind === "report" ? analysis : null;
    const targetOffer = report?.offer.target ?? null;
    const walkAwayOffer = report?.offer.walkAway ?? null;
    return {
      parcel,
      source: "comps",
      sourceLabel: `${matched.length} uploaded ${matched.length === 1 ? "comp" : "comps"} matched by county/state${parcel.fips ? "/FIPS" : ""}`,
      matchedCompCount: matched.length,
      marketValue: report?.offer.marketValue ?? null,
      targetOffer,
      walkAwayOffer,
      spreadVsTarget: spreadVsOffer(parcel.askingPrice, targetOffer),
      spreadVsWalkAway: spreadVsOffer(parcel.askingPrice, walkAwayOffer),
      confidence: report?.confidence ?? null,
      flags: flagsFromReport(analysis),
      withheld: report ? report.withheld : true,
      passing: isPassing({
        withheld: report ? report.withheld : true,
        targetOffer,
        walkAwayOffer,
        askingPrice: parcel.askingPrice,
      }),
      analysis,
      comps: outcome.comps,
    };
  }

  if (parcel.baselinePpa != null && parcel.baselinePpa > 0) {
    const report: BuyBoxReport = buildBuyBoxFromBaseline({
      intake,
      parcel: {
        address: parcel.address,
        apn: parcel.apn,
        county: parcel.county,
        state: parcel.state,
        acres: parcel.acres,
        fips: parcel.fips || undefined,
        notes: [],
      },
      baselinePricePerAcre: parcel.baselinePpa,
      settings,
      asOf,
    });
    return {
      parcel,
      source: "baseline",
      sourceLabel: `Baseline $${Math.round(parcel.baselinePpa).toLocaleString("en-US")}/acre from the import — not verified comps`,
      matchedCompCount: 0,
      marketValue: report.offer.marketValue,
      targetOffer: report.offer.target,
      walkAwayOffer: report.offer.walkAway,
      spreadVsTarget: spreadVsOffer(parcel.askingPrice, report.offer.target),
      spreadVsWalkAway: spreadVsOffer(parcel.askingPrice, report.offer.walkAway),
      confidence: report.confidence,
      flags: report.flags.map((flag) => flag.text),
      withheld: report.withheld,
      passing: isPassing({
        withheld: report.withheld,
        targetOffer: report.offer.target,
        walkAwayOffer: report.offer.walkAway,
        askingPrice: parcel.askingPrice,
      }),
      analysis: report,
      comps: [],
    };
  }

  const empty = await analyzeDeal(intake, settings, asOf, { comps: [] });
  return {
    parcel,
    source: "none",
    sourceLabel: "No matching county comps and no baseline $/acre. Dirt Check did not invent sales.",
    matchedCompCount: 0,
    marketValue: null,
    targetOffer: null,
    walkAwayOffer: null,
    spreadVsTarget: null,
    spreadVsWalkAway: null,
    confidence: empty.analysis.kind === "report" ? empty.analysis.confidence : null,
    flags: [
      "No matching county comps and no baseline $/acre. Upload comps for this county or add a baseline $/acre column.",
      ...flagsFromReport(empty.analysis),
    ],
    withheld: true,
    passing: false,
    analysis: empty.analysis,
    comps: [],
  };
}

export async function screenParcels(
  parcels: ParcelLead[],
  comps: CompWithFips[],
  settings: OrgSettings,
  asOf = new Date(),
): Promise<ScreenedParcel[]> {
  const results: ScreenedParcel[] = [];
  for (const parcel of parcels) {
    results.push(await screenParcel(parcel, comps, settings, asOf));
  }
  return results;
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function screenedParcelsToCsv(rows: ScreenedParcel[]): string {
  const headers = [
    "address",
    "apn",
    "county",
    "state",
    "acres",
    "sellerAsking",
    "marketValue",
    "targetOffer",
    "walkAway",
    "spreadVsTarget",
    "spreadVsWalkAway",
    "confidence",
    "source",
    "passing",
    "flags",
  ];
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.parcel.address),
        csvCell(row.parcel.apn),
        csvCell(row.parcel.county),
        csvCell(row.parcel.state),
        csvCell(row.parcel.acres),
        csvCell(row.parcel.askingPrice),
        csvCell(row.marketValue),
        csvCell(row.targetOffer),
        csvCell(row.walkAwayOffer),
        csvCell(row.spreadVsTarget),
        csvCell(row.spreadVsWalkAway),
        csvCell(row.confidence),
        csvCell(row.sourceLabel),
        csvCell(row.passing ? "yes" : "no"),
        csvCell(row.flags.join(" | ")),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

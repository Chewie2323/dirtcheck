import { buildBuyBox, type BuyBoxReport } from "./buybox/engine";
import { getProvider } from "./comps";
import { parseCurationJson, splitCuratedComps, type CompCuration } from "./comps/curation";
import { parseManualCompsJson } from "./comps/csv";
import { fetchManualComps } from "./comps/manual-provider";
import { verifyComps } from "./comps/verify";
import type { OrgSettings } from "./settings";
import type { DealIntake, LandComp, LandPortalStub, ParcelHint } from "./types";

export interface StubAnalysis {
  kind: "stub";
  analyzedAt: string;
  settings: OrgSettings;
  stub: LandPortalStub;
}

export type StoredAnalysis = BuyBoxReport | StubAnalysis;

export interface AnalyzeOptions {
  comps?: LandComp[];
  curation?: CompCuration;
  reuseComps?: boolean;
  synthetic?: boolean;
  parcel?: ParcelHint;
  providerNotes?: string[];
}

export interface AnalyzeOutcome {
  analysis: StoredAnalysis;
  comps: LandComp[];
}

export function analysisStatus(analysis: StoredAnalysis): "ready" | "review" | "withheld" | "stub" {
  if (analysis.kind === "stub") return "stub";
  if (analysis.withheld || analysis.offer.walkAway == null) return "withheld";
  if (analysis.humanReview) return "review";
  return "ready";
}

export function compsFromDealRow(row: {
  compsJson?: string | null;
  county: string;
  state: string;
  intakeJson: string;
}): LandComp[] {
  let roadAccess: DealIntake["roadAccess"] = "paved";
  try {
    const intake = JSON.parse(row.intakeJson) as DealIntake;
    if (intake.roadAccess) roadAccess = intake.roadAccess;
  } catch {
    // Keep the paved fallback when an older row has unreadable intake JSON.
  }
  return parseManualCompsJson(row.compsJson ?? "[]", {
    county: row.county,
    state: row.state,
    roadAccess,
  });
}

export function curationFromDealRow(row: { curationJson?: string | null }): CompCuration {
  return parseCurationJson(row.curationJson);
}

function queryFromIntake(intake: DealIntake, asOf: Date) {
  return {
    address: intake.address,
    apn: intake.apn,
    county: intake.county,
    state: intake.state,
    acres: intake.acres,
    asOf,
  };
}

function reportFromComps(input: {
  intake: DealIntake;
  settings: OrgSettings;
  asOf: Date;
  comps: LandComp[];
  parcel: ParcelHint;
  synthetic: boolean;
  providerNotes: string[];
  curation: CompCuration;
}): BuyBoxReport {
  const { included, excluded } = splitCuratedComps(input.comps, input.curation);
  const county = input.intake.county.trim() || input.parcel.county;
  const state = input.intake.state.trim() || input.parcel.state;
  const verified = verifyComps({
    subject: {
      county,
      state,
      acres: input.intake.acres,
      roadAccess: input.intake.roadAccess,
    },
    comps: included,
    settings: input.settings,
    asOf: input.asOf,
  });
  if (excluded.length) {
    verified.rejected = [...excluded, ...verified.rejected];
    verified.notes = [
      `${excluded.length} ${excluded.length === 1 ? "comp was" : "comps were"} excluded by the reviewer and left out of the math.`,
      ...verified.notes,
    ];
  }
  return buildBuyBox({
    intake: input.intake,
    parcel: input.parcel,
    synthetic: input.synthetic,
    providerNotes: input.providerNotes,
    verified,
    settings: input.settings,
    asOf: input.asOf,
    provider: input.intake.provider,
  });
}

export async function analyzeDeal(
  intake: DealIntake,
  settings: OrgSettings,
  asOf = new Date(),
  options: AnalyzeOptions = {},
): Promise<AnalyzeOutcome> {
  const curation = options.curation ?? { excluded: {} };
  const query = queryFromIntake(intake, asOf);

  if (intake.provider === "manual" || options.reuseComps) {
    const comps = options.comps ?? [];
    const fetched = fetchManualComps(query, comps);
    const synthetic =
      intake.provider === "manual"
        ? false
        : Boolean(options.synthetic) || comps.some((comp) => comp.source === "demo-synthetic");
    const parcel =
      options.parcel ??
      (intake.provider === "manual"
        ? fetched.parcel
        : {
            address: intake.address,
            apn: intake.apn,
            county: intake.county,
            state: intake.state,
            acres: intake.acres,
            notes: options.providerNotes ?? [],
          });
    const providerNotes =
      intake.provider === "manual"
        ? fetched.notes
        : options.providerNotes ?? [
            `${comps.length} stored ${comps.length === 1 ? "comp" : "comps"} reused for this re-underwrite.`,
          ];
    const labeled =
      intake.provider === "manual"
        ? fetched.comps
        : comps.map((comp) => ({ ...comp }));
    return {
      comps: labeled,
      analysis: reportFromComps({
        intake,
        settings,
        asOf,
        comps: labeled,
        parcel: {
          ...parcel,
          notes:
            intake.provider === "manual"
              ? fetched.parcel.notes
              : parcel.notes,
        },
        synthetic,
        providerNotes,
        curation,
      }),
    };
  }

  const fetched = await getProvider(intake.provider).fetch(query);

  if (!fetched.ok) {
    return {
      comps: [],
      analysis: {
        kind: "stub",
        analyzedAt: asOf.toISOString(),
        settings,
        stub: fetched,
      },
    };
  }

  return {
    comps: fetched.comps,
    analysis: reportFromComps({
      intake,
      settings,
      asOf,
      comps: fetched.comps,
      parcel: fetched.parcel,
      synthetic: fetched.synthetic,
      providerNotes: fetched.notes,
      curation,
    }),
  };
}

export async function analyzeIntake(
  intake: DealIntake,
  settings: OrgSettings,
  asOf = new Date(),
  options: AnalyzeOptions = {},
): Promise<StoredAnalysis> {
  const outcome = await analyzeDeal(intake, settings, asOf, options);
  return outcome.analysis;
}

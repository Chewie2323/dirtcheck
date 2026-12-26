import { EXIT_STRATEGIES, type Confidence, type ExitStrategy } from "./types";

export const PIPELINE_STATUSES = [
  "new",
  "underwritten",
  "offer_sent",
  "under_contract",
  "passed",
  "closed",
] as const;

export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export const PIPELINE_LABELS: Record<PipelineStatus, string> = {
  new: "New",
  underwritten: "Underwritten",
  offer_sent: "Offer sent",
  under_contract: "Under contract",
  passed: "Passed",
  closed: "Closed",
};

export const DEAL_SORTS = ["updated", "target", "acres", "confidence"] as const;
export type DealSort = (typeof DEAL_SORTS)[number];

export const CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

const LEGACY_ANALYSIS_STATUSES = new Set(["ready", "review", "withheld", "stub"]);

export interface DealListRow {
  id: string;
  address: string;
  apn: string;
  county: string;
  state: string;
  acres: number;
  exitStrategy: string;
  targetOffer: number | null;
  walkAwayOffer: number | null;
  confidence: string | null;
  status: string;
  notes: string;
  sellerAskingPrice: number | null;
  marketValue: number | null;
  updatedAt: Date | string;
}

export interface DealFilters {
  q: string;
  status: string;
  confidence: string;
  exit: string;
  county: string;
  state: string;
  sort: DealSort;
}

export interface PipelineSummary {
  total: number;
  byStatus: Record<PipelineStatus, number>;
  targetOfferVolume: number;
}

export function isPipelineStatus(value: string): value is PipelineStatus {
  return (PIPELINE_STATUSES as readonly string[]).includes(value);
}

/** Map stored status, including Milestone 1 analysis statuses, onto the pipeline. */
export function normalizePipelineStatus(value: string | null | undefined): PipelineStatus {
  if (value && isPipelineStatus(value)) return value;
  if (value === "stub") return "new";
  if (value && LEGACY_ANALYSIS_STATUSES.has(value)) return "underwritten";
  return "underwritten";
}

export function pipelineStatusFromAnalysis(kind: "report" | "stub"): PipelineStatus {
  return kind === "stub" ? "new" : "underwritten";
}

/**
 * Seller asking minus the offer. Positive means the seller is above that offer
 * (room to negotiate down). Null when either side is missing.
 */
export function spreadVsOffer(
  sellerAskingPrice: number | null | undefined,
  offer: number | null | undefined,
): number | null {
  if (sellerAskingPrice == null || offer == null) return null;
  if (!Number.isFinite(sellerAskingPrice) || !Number.isFinite(offer)) return null;
  return Math.round(sellerAskingPrice - offer);
}

export function parseDealFilters(input: Record<string, string | string[] | undefined>): DealFilters {
  const one = (key: string) => {
    const value = input[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const sortRaw = one("sort");
  const sort = (DEAL_SORTS as readonly string[]).includes(sortRaw) ? (sortRaw as DealSort) : "updated";
  return {
    q: one("q").slice(0, 120),
    status: one("status"),
    confidence: one("confidence"),
    exit: one("exit"),
    county: one("county").slice(0, 80),
    state: one("state").slice(0, 2).toUpperCase(),
    sort,
  };
}

function haystack(row: DealListRow): string {
  return [row.address, row.apn, row.county, row.state, row.notes].join(" ").toLowerCase();
}

export function filterDeals(rows: DealListRow[], filters: DealFilters): DealListRow[] {
  const query = filters.q.toLowerCase();
  return rows.filter((row) => {
    if (query && !haystack(row).includes(query)) return false;
    if (filters.status && normalizePipelineStatus(row.status) !== filters.status) return false;
    if (filters.confidence && (row.confidence ?? "") !== filters.confidence) return false;
    if (filters.exit && row.exitStrategy !== filters.exit) return false;
    if (filters.county && !row.county.toLowerCase().includes(filters.county.toLowerCase())) return false;
    if (filters.state && row.state.toUpperCase() !== filters.state) return false;
    return true;
  });
}

const CONFIDENCE_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };

function updatedMs(value: Date | string): number {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

export function sortDeals(rows: DealListRow[], sort: DealSort): DealListRow[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    if (sort === "target") return (b.targetOffer ?? -1) - (a.targetOffer ?? -1);
    if (sort === "acres") return b.acres - a.acres;
    if (sort === "confidence") {
      return (CONFIDENCE_RANK[b.confidence ?? ""] ?? 0) - (CONFIDENCE_RANK[a.confidence ?? ""] ?? 0);
    }
    return updatedMs(b.updatedAt) - updatedMs(a.updatedAt);
  });
  return copy;
}

export function pipelineSummary(rows: DealListRow[]): PipelineSummary {
  const byStatus = Object.fromEntries(PIPELINE_STATUSES.map((status) => [status, 0])) as Record<
    PipelineStatus,
    number
  >;
  let targetOfferVolume = 0;
  for (const row of rows) {
    byStatus[normalizePipelineStatus(row.status)] += 1;
    if (row.targetOffer != null && Number.isFinite(row.targetOffer)) {
      targetOfferVolume += row.targetOffer;
    }
  }
  return { total: rows.length, byStatus, targetOfferVolume };
}

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function isoDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

export const DEAL_CSV_HEADERS = [
  "address",
  "apn",
  "county",
  "state",
  "acres",
  "status",
  "primaryExit",
  "marketValue",
  "targetOffer",
  "walkAway",
  "sellerAsking",
  "spreadVsTarget",
  "confidence",
  "updatedDate",
  "notes",
] as const;

export function dealsToCsv(rows: DealListRow[]): string {
  const lines = [DEAL_CSV_HEADERS.join(",")];
  for (const row of rows) {
    const spread = spreadVsOffer(row.sellerAskingPrice, row.targetOffer);
    lines.push(
      [
        csvCell(row.address),
        csvCell(row.apn),
        csvCell(row.county),
        csvCell(row.state),
        csvCell(row.acres),
        csvCell(normalizePipelineStatus(row.status)),
        csvCell(row.exitStrategy),
        csvCell(row.marketValue),
        csvCell(row.targetOffer),
        csvCell(row.walkAwayOffer),
        csvCell(row.sellerAskingPrice),
        csvCell(spread),
        csvCell(row.confidence),
        csvCell(isoDate(row.updatedAt)),
        csvCell(row.notes),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function isConfidence(value: string): value is Confidence {
  return (CONFIDENCE_LEVELS as readonly string[]).includes(value);
}

export function isExitStrategy(value: string): value is ExitStrategy {
  return (EXIT_STRATEGIES as readonly string[]).includes(value);
}

export function marketValueFromReport(reportJson: string | null | undefined): number | null {
  if (!reportJson) return null;
  try {
    const parsed = JSON.parse(reportJson) as {
      kind?: string;
      offer?: { marketValue?: number | null };
      math?: { marketValue?: number | null };
    };
    if (parsed.kind !== "report") return null;
    const value = parsed.offer?.marketValue ?? parsed.math?.marketValue ?? null;
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function sellerAskingFromDeal(row: {
  sellerAskingPrice?: number | null;
  intakeJson?: string | null;
}): number | null {
  if (row.sellerAskingPrice != null && Number.isFinite(row.sellerAskingPrice)) {
    return row.sellerAskingPrice;
  }
  if (!row.intakeJson) return null;
  try {
    const intake = JSON.parse(row.intakeJson) as { askingPrice?: number | null };
    return typeof intake.askingPrice === "number" && Number.isFinite(intake.askingPrice)
      ? intake.askingPrice
      : null;
  } catch {
    return null;
  }
}

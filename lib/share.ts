import { randomBytes } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { StoredAnalysis } from "./analyze";
import { compareExits, type BuyBoxReport, type ExitComparison } from "./buybox/engine";
import { db } from "./db";
import { deal, organization } from "./db/schema";
import type { Db } from "./db/types";
import type { DealIntake } from "./types";

/** 32 random bytes, URL-safe. 43 characters, matching invite tokens. */
export const SHARE_TOKEN_BYTES = 32;
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

export function isShareToken(token: string): boolean {
  return typeof token === "string" && SHARE_TOKEN_RE.test(token);
}

export interface DealShareState {
  dealId: string;
  enabled: boolean;
  token: string | null;
  hideOffers: boolean;
  enabledAt: Date | null;
}

export interface SharedDealRecord {
  dealId: string;
  organizationId: string;
  workspaceName: string;
  address: string;
  apn: string;
  county: string;
  state: string;
  acres: number;
  intakeJson: string;
  reportJson: string | null;
  hideOffers: boolean;
  shareEnabledAt: Date;
}

export interface PacketOfferView {
  hideOffers: boolean;
  showOfferPrices: boolean;
  showFourExits: boolean;
  marketValue: number | null;
  target: number | null;
  walkAway: number | null;
  exits: ExitComparison[];
}

function shareIsLive(row: { shareToken: string | null; shareEnabledAt: Date | null }): boolean {
  return Boolean(row.shareToken && row.shareEnabledAt);
}

export async function getDealShareState(
  organizationId: string,
  dealId: string,
  database: Db = db,
): Promise<DealShareState | null> {
  const [row] = await database
    .select({
      id: deal.id,
      shareToken: deal.shareToken,
      shareEnabledAt: deal.shareEnabledAt,
      shareHideOffers: deal.shareHideOffers,
    })
    .from(deal)
    .where(and(eq(deal.id, dealId), eq(deal.organizationId, organizationId)))
    .limit(1);
  if (!row) return null;
  const enabled = shareIsLive(row);
  return {
    dealId: row.id,
    enabled,
    token: enabled ? row.shareToken : null,
    hideOffers: Boolean(row.shareHideOffers),
    enabledAt: enabled ? row.shareEnabledAt : null,
  };
}

async function writeShare(
  organizationId: string,
  dealId: string,
  values: {
    shareToken: string | null;
    shareEnabledAt: Date | null;
    shareHideOffers: boolean;
  },
  database: Db,
): Promise<DealShareState | null> {
  const updated = await database
    .update(deal)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(deal.id, dealId), eq(deal.organizationId, organizationId)))
    .returning({
      id: deal.id,
      shareToken: deal.shareToken,
      shareEnabledAt: deal.shareEnabledAt,
      shareHideOffers: deal.shareHideOffers,
    });
  const row = updated[0];
  if (!row) return null;
  const enabled = shareIsLive(row);
  return {
    dealId: row.id,
    enabled,
    token: enabled ? row.shareToken : null,
    hideOffers: Boolean(row.shareHideOffers),
    enabledAt: enabled ? row.shareEnabledAt : null,
  };
}

export async function enableDealShare(
  organizationId: string,
  dealId: string,
  hideOffers: boolean,
  database: Db = db,
  now: Date = new Date(),
): Promise<DealShareState | null> {
  const current = await getDealShareState(organizationId, dealId, database);
  if (!current) return null;
  if (current.enabled && current.token) {
    return writeShare(
      organizationId,
      dealId,
      {
        shareToken: current.token,
        shareEnabledAt: current.enabledAt ?? now,
        shareHideOffers: hideOffers,
      },
      database,
    );
  }
  return writeShare(
    organizationId,
    dealId,
    {
      shareToken: generateShareToken(),
      shareEnabledAt: now,
      shareHideOffers: hideOffers,
    },
    database,
  );
}

export async function setDealShareHideOffers(
  organizationId: string,
  dealId: string,
  hideOffers: boolean,
  database: Db = db,
): Promise<DealShareState | null> {
  const current = await getDealShareState(organizationId, dealId, database);
  if (!current?.enabled || !current.token) return current;
  return writeShare(
    organizationId,
    dealId,
    {
      shareToken: current.token,
      shareEnabledAt: current.enabledAt,
      shareHideOffers: hideOffers,
    },
    database,
  );
}

export async function regenerateDealShare(
  organizationId: string,
  dealId: string,
  hideOffers: boolean,
  database: Db = db,
  now: Date = new Date(),
): Promise<DealShareState | null> {
  const current = await getDealShareState(organizationId, dealId, database);
  if (!current) return null;
  return writeShare(
    organizationId,
    dealId,
    {
      shareToken: generateShareToken(),
      shareEnabledAt: now,
      shareHideOffers: hideOffers,
    },
    database,
  );
}

export async function revokeDealShare(
  organizationId: string,
  dealId: string,
  database: Db = db,
): Promise<DealShareState | null> {
  const current = await getDealShareState(organizationId, dealId, database);
  if (!current) return null;
  return writeShare(
    organizationId,
    dealId,
    {
      shareToken: null,
      shareEnabledAt: null,
      shareHideOffers: false,
    },
    database,
  );
}

/**
 * Public lookup by share token. Does not take an organization id: the token is
 * the capability. Notes and other workspace deals are never selected.
 */
export async function findSharedDeal(token: string, database: Db = db): Promise<SharedDealRecord | null> {
  if (!isShareToken(token)) return null;
  const [row] = await database
    .select({
      dealId: deal.id,
      organizationId: deal.organizationId,
      workspaceName: organization.name,
      address: deal.address,
      apn: deal.apn,
      county: deal.county,
      state: deal.state,
      acres: deal.acres,
      intakeJson: deal.intakeJson,
      reportJson: deal.reportJson,
      hideOffers: deal.shareHideOffers,
      shareEnabledAt: deal.shareEnabledAt,
      shareToken: deal.shareToken,
    })
    .from(deal)
    .innerJoin(organization, eq(organization.id, deal.organizationId))
    .where(and(eq(deal.shareToken, token), isNotNull(deal.shareEnabledAt)))
    .limit(1);
  if (!row?.shareEnabledAt || row.shareToken !== token) return null;
  return {
    dealId: row.dealId,
    organizationId: row.organizationId,
    workspaceName: row.workspaceName,
    address: row.address,
    apn: row.apn,
    county: row.county,
    state: row.state,
    acres: row.acres,
    intakeJson: row.intakeJson,
    reportJson: row.reportJson,
    hideOffers: Boolean(row.hideOffers),
    shareEnabledAt: row.shareEnabledAt,
  };
}

export function packetOfferView(
  report: BuyBoxReport,
  intake: DealIntake,
  hideOffers: boolean,
): PacketOfferView {
  const exits = compareExits({
    exits: report.exits ?? [],
    math: report.math,
    settings: report.settings,
    kept: report.kept,
    withheld: report.withheld,
    intakeLandlocked: intake.roadAccess === "landlocked",
  });
  if (hideOffers) {
    return {
      hideOffers: true,
      showOfferPrices: false,
      showFourExits: false,
      marketValue: report.offer.marketValue,
      target: null,
      walkAway: null,
      exits: [],
    };
  }
  return {
    hideOffers: false,
    showOfferPrices: true,
    showFourExits: true,
    marketValue: report.offer.marketValue,
    target: report.offer.target,
    walkAway: report.offer.walkAway,
    exits,
  };
}

const OFFER_LEAK = /offer|walk-away|walk away|target|seller'?s ask|asking|profit|exit value/i;

function redactFlagText(text: string): string | null {
  if (!OFFER_LEAK.test(text)) return text;
  if (/seller'?s ask|asking/i.test(text)) return null;
  return text
    .replace(/walk-away is not positive/gi, "the indicated value does not support a bid")
    .replace(/walk-away/gi, "indicated value")
    .replace(/target opening/gi, "opening number");
}

/** Strip internal offer numbers from a stored analysis for a redacted packet. */
export function redactAnalysisOffers(analysis: StoredAnalysis, hideOffers: boolean): StoredAnalysis {
  if (!hideOffers || analysis.kind !== "report") return analysis;
  const flags = analysis.flags
    .map((flag) => {
      const text = redactFlagText(flag.text);
      return text ? { ...flag, text } : null;
    })
    .filter((flag): flag is BuyBoxReport["flags"][number] => flag != null);
  return {
    ...analysis,
    offer: {
      ...analysis.offer,
      target: null,
      walkAway: null,
      calculatedTarget: null,
      calculatedWalkAway: null,
    },
    math: {
      ...analysis.math,
      exitValue: null,
      afterCosts: null,
      walkAway: null,
      target: null,
    },
    exits: [],
    flags,
    withholdReason: analysis.withholdReason ? redactFlagText(analysis.withholdReason) : null,
    steps: analysis.steps.filter((step) => !OFFER_LEAK.test(`${step.title} ${step.result} ${step.detail}`)),
  };
}

/** Public packets never carry the workspace seller-asking figure. */
export function publicIntake(intake: DealIntake): DealIntake {
  return { ...intake, askingPrice: null };
}

export function publicPacketContainsNotes(payload: unknown, notes: string): boolean {
  if (!notes.trim()) return false;
  return JSON.stringify(payload).includes(notes);
}

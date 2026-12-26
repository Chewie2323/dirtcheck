"use server";

import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  analyzeDeal,
  compsFromDealRow,
  curationFromDealRow,
  type StoredAnalysis,
} from "./analyze";
import { auth } from "./auth";
import { EMPTY_CURATION, curationFromForm, type CompCuration } from "./comps/curation";
import { normalizeStoredComp, parseManualCompsJson } from "./comps/csv";
import { db } from "./db";
import { deal, membership, orgSettings, organization, user } from "./db/schema";
import { deleteDeal, getDeal, listDeals, updateDeal } from "./deals";
import { intakeFromFormData } from "./intake";
import type { DealIntake, LandComp } from "./types";
import { safeNext } from "./next-path";
import { acceptInvite, createInvite, removeMember, revokeInvite } from "./invites";
import { canDeleteDeal, canManageWorkspace, canShareDeal, canUpdateDeal } from "./permissions";
import {
  isPipelineStatus,
  normalizePipelineStatus,
  pipelineStatusFromAnalysis,
} from "./pipeline";
import { parseParcelCsv } from "./batch/parcels";
import { parseCountyCompsCsv, screenParcels, type ScreenedParcel } from "./batch/screen";
import { provisionWorkspace } from "./provision";
import { clientIp } from "./request";
import { LIMITS, consumeRateLimit, limitMessage } from "./rate-limit";
import {
  enableDealShare,
  regenerateDealShare,
  revokeDealShare,
  setDealShareHideOffers,
} from "./share";
import { DEFAULT_SETTINGS } from "./settings";
import { settingsFromFormData } from "./settings-form";
import { appBaseUrl } from "./url";
import { ORG_COOKIE, currentSession, requireWorkspace } from "./workspace";

export interface ActionState {
  error?: string;
  /** A one-time invite link, shown to the person who created it. */
  inviteLink?: string;
}

async function rememberOrg(organizationId: string) {
  const jar = await cookies();
  jar.set(ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 400,
  });
}

function safeAuthMessage(error: unknown, fallback: string): string {
  console.error(error);
  const message = error instanceof Error ? error.message : "";
  if (/exist|already/i.test(message)) return "An account with that email already exists.";
  if (/password/i.test(message) && /short|8|character/i.test(message)) {
    return "Use at least 8 characters for the password.";
  }
  return fallback;
}

export async function signupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const workspaceName = String(formData.get("workspaceName") || "").trim();
  const next = safeNext(formData.get("next"));
  if (name.length < 2) return { error: "Enter your name." };
  if (!email.includes("@") || email.length > 160) return { error: "Enter a valid email." };
  if (password.length < 8) return { error: "Use at least 8 characters for the password." };
  // Someone joining through an invite does not need a workspace of their own.
  if (!next && workspaceName.length < 2) {
    return { error: "Name the workspace. This is the company or team that owns the deals." };
  }

  const limited = await consumeRateLimit(`action:signup:ip:${await clientIp()}`, LIMITS.signupPerIp);
  if (!limited.allowed) return { error: limitMessage(limited) };

  try {
    await auth.api.signUpEmail({
      body: { name, email, password },
      headers: await headers(),
    });
  } catch (error) {
    return { error: safeAuthMessage(error, "Could not create that account.") };
  }

  if (next) redirect(next);

  const [created] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (!created) return { error: "The account was created, but the workspace could not be attached. Try signing in." };

  let orgId: string;
  try {
    orgId = await provisionWorkspace(created.id, workspaceName);
  } catch (error) {
    console.error(error);
    // The account exists, so signing in later creates the workspace.
    return { error: "Your account was created, but the workspace could not be set up. Sign in to finish." };
  }
  await rememberOrg(orgId);
  redirect("/deals");
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const next = safeNext(formData.get("next"));
  if (!email || !password) return { error: "Enter your email and password." };

  const ipLimit = await consumeRateLimit(`action:login:ip:${await clientIp()}`, LIMITS.loginPerIp);
  if (!ipLimit.allowed) return { error: limitMessage(ipLimit) };
  const emailLimit = await consumeRateLimit(`action:login:email:${email}`, LIMITS.loginPerEmail);
  if (!emailLimit.allowed) return { error: limitMessage(emailLimit) };

  try {
    await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    });
  } catch (error) {
    return { error: safeAuthMessage(error, "Email or password is wrong.") };
  }

  if (next) redirect(next);

  const [found] = await db
    .select({ id: user.id, name: user.name, organizationId: membership.organizationId })
    .from(user)
    .leftJoin(membership, eq(membership.userId, user.id))
    .where(eq(user.email, email))
    .limit(1);
  if (!found) return { error: "Email or password is wrong." };

  let organizationId = found.organizationId;
  if (!organizationId) {
    // A signup that was interrupted after the account was created. Finish it.
    try {
      organizationId = await provisionWorkspace(found.id, `${found.name}'s workspace`);
    } catch (error) {
      console.error(error);
      return { error: "Signed in, but the workspace could not be set up. Try again." };
    }
  }
  await rememberOrg(organizationId);
  redirect("/deals");
}

export async function logoutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  const jar = await cookies();
  jar.delete(ORG_COOKIE);
  redirect("/login");
}

function compsFromCreateForm(formData: FormData, intake: DealIntake): LandComp[] {
  return parseManualCompsJson(String(formData.get("manualComps") || "[]"), {
    county: intake.county,
    state: intake.state,
    roadAccess: intake.roadAccess,
  }).map((comp) => ({ ...comp, source: "user-imported" as const }));
}

function overlayAssumptions(base: DealIntake, formData: FormData): DealIntake {
  const merged = formDataFromIntake(base as unknown as Record<string, unknown>);
  for (const key of [
    "acres",
    "roadAccess",
    "flood",
    "floodPct",
    "hoa",
    "backTaxes",
    "liens",
    "mortgage",
    "survey",
    "clearTitle",
    "exitStrategy",
    "zoning",
  ]) {
    const value = formData.get(key);
    if (typeof value === "string") merged.set(key, value);
  }
  for (const key of ["power", "water", "sewer"] as const) {
    merged.delete(key);
    if (formData.get(key) === "on") merged.set(key, "on");
  }
  merged.set("provider", base.provider);
  merged.set("address", base.address);
  merged.set("apn", base.apn);
  merged.set("county", base.county);
  merged.set("state", base.state);
  merged.set("ownerType", base.ownerType);
  const parsed = intakeFromFormData(merged);
  return parsed.ok ? parsed.intake : base;
}

function newCompFromForm(formData: FormData, intake: DealIntake, index: number): LandComp | null {
  const address = String(formData.get("newAddress") || "").trim();
  if (!address) return null;
  return normalizeStoredComp(
    {
      id: `user-added-${crypto.randomUUID()}`,
      address,
      acres: Number(formData.get("newAcres")),
      salePrice: Number(String(formData.get("newSalePrice") || "").replace(/[$,\s]/g, "")),
      saleDate: String(formData.get("newSaleDate") || ""),
      distanceMiles: Number(formData.get("newDistance") || 0),
      roadAccess: String(formData.get("newRoadAccess") || intake.roadAccess),
      floodShare: Number(formData.get("newFloodPct") || 0) / 100,
      notes: String(formData.get("newNotes") || ""),
      county: intake.county,
      state: intake.state,
      source: "user-imported",
      armLength: true,
      hasHouse: false,
      bundle: false,
      distress: false,
    },
    { county: intake.county, state: intake.state, roadAccess: intake.roadAccess },
    index,
  );
}

async function saveDeal(input: {
  organizationId: string;
  userId: string;
  intake: ReturnType<typeof intakeFromFormData> & { ok: true };
  analysis: StoredAnalysis;
  comps: LandComp[];
  curation: CompCuration;
  dealId?: string;
}) {
  const intake = input.intake.intake;
  const now = new Date();
  const offer = input.analysis.kind === "report" ? input.analysis.offer : null;
  const values = {
    address: intake.address,
    apn: intake.apn,
    county: intake.county,
    state: intake.state,
    acres: intake.acres,
    exitStrategy: intake.exitStrategy,
    intakeJson: JSON.stringify(intake),
    reportJson: JSON.stringify(input.analysis),
    compsJson: JSON.stringify(input.comps),
    curationJson: JSON.stringify(input.curation),
    targetOffer: offer?.target ?? null,
    walkAwayOffer: offer?.walkAway ?? null,
    confidence: input.analysis.kind === "report" ? input.analysis.confidence : null,
    sellerAskingPrice: intake.askingPrice,
    updatedAt: now,
  };
  if (input.dealId) {
    await updateDeal(input.organizationId, input.dealId, values);
    return input.dealId;
  }
  const id = crypto.randomUUID();
  await db.insert(deal).values({
    id,
    organizationId: input.organizationId,
    createdBy: input.userId,
    createdAt: now,
    status: pipelineStatusFromAnalysis(input.analysis.kind),
    notes: "",
    ...values,
  });
  return id;
}

export async function createDealAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workspace = await requireWorkspace();
  const parsed = intakeFromFormData(formData);
  if (!parsed.ok) return { error: parsed.error };
  const manualComps = parsed.intake.provider === "manual" ? compsFromCreateForm(formData, parsed.intake) : [];
  if (parsed.intake.provider === "manual" && manualComps.length === 0) {
    return { error: "Add at least one vacant-land sale, or upload a CSV of comps, before running the buy box." };
  }
  try {
    const outcome = await analyzeDeal(parsed.intake, workspace.settings, new Date(), {
      comps: parsed.intake.provider === "manual" ? manualComps : undefined,
    });
    const id = await saveDeal({
      organizationId: workspace.organization.id,
      userId: workspace.user.id,
      intake: parsed,
      analysis: outcome.analysis,
      comps: outcome.comps,
      curation: EMPTY_CURATION,
    });
    redirect(`/deals/${id}`);
  } catch (error) {
    if (typeof error === "object" && error && "digest" in error) throw error;
    console.error(error);
    return { error: "The analysis failed, so the deal was not saved." };
  }
}

export async function rerunDealAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  const intake = JSON.parse(row.intakeJson) as DealIntake;
  const parsed = intakeFromFormData(formDataFromIntake(intake as unknown as Record<string, unknown>));
  if (!parsed.ok) redirect(`/deals/${id}`);
  const stored = compsFromDealRow(row);
  const refresh = formData.get("refreshComps") === "1";
  const reuse = parsed.intake.provider === "manual" || (!refresh && stored.length > 0);
  const previous = row.reportJson ? (JSON.parse(row.reportJson) as StoredAnalysis) : null;
  const outcome = await analyzeDeal(parsed.intake, workspace.settings, new Date(), {
    comps: reuse ? stored : undefined,
    reuseComps: reuse,
    curation: refresh ? EMPTY_CURATION : curationFromDealRow(row),
    synthetic: previous?.kind === "report" ? previous.synthetic : false,
    providerNotes: previous?.kind === "report" ? previous.parcelNotes : undefined,
  });
  await saveDeal({
    organizationId: workspace.organization.id,
    userId: workspace.user.id,
    intake: parsed,
    analysis: outcome.analysis,
    comps: outcome.comps.length ? outcome.comps : stored,
    curation: refresh ? EMPTY_CURATION : curationFromDealRow(row),
    dealId: id,
  });
  redirect(`/deals/${id}`);
}

export async function reunderwriteDealAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  const row = await getDeal(workspace.organization.id, id);
  if (!row) return { error: "That deal is not in this workspace." };
  let intake: DealIntake;
  try {
    intake = JSON.parse(row.intakeJson) as DealIntake;
  } catch {
    return { error: "The saved intake could not be read." };
  }
  const nextIntake = overlayAssumptions(intake, formData);
  const parsed = intakeFromFormData(formDataFromIntake(nextIntake as unknown as Record<string, unknown>));
  if (!parsed.ok) return { error: parsed.error };

  const stored = compsFromDealRow(row);
  const report = row.reportJson ? (JSON.parse(row.reportJson) as StoredAnalysis) : null;
  const fallback =
    stored.length > 0
      ? stored
      : report?.kind === "report"
        ? [...report.kept, ...report.rejected]
        : [];
  const added = newCompFromForm(formData, parsed.intake, fallback.length);
  const comps = added ? [...fallback, added] : fallback;
  const curation = curationFromForm(formData, comps);

  try {
    const outcome = await analyzeDeal(parsed.intake, workspace.settings, new Date(), {
      comps,
      reuseComps: true,
      curation,
      synthetic: parsed.intake.provider === "manual" ? false : report?.kind === "report" ? report.synthetic : false,
      providerNotes: report?.kind === "report" ? report.parcelNotes : undefined,
    });
    await saveDeal({
      organizationId: workspace.organization.id,
      userId: workspace.user.id,
      intake: parsed,
      analysis: outcome.analysis,
      comps: outcome.comps,
      curation,
      dealId: id,
    });
  } catch (error) {
    console.error(error);
    return { error: "The buy box could not be re-run. The previous report is unchanged." };
  }
  redirect(`/deals/${id}`);
}

export async function switchExitAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  const exitStrategy = String(formData.get("exitStrategy") || "");
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  let intake: DealIntake;
  try {
    intake = JSON.parse(row.intakeJson) as DealIntake;
  } catch {
    redirect(`/deals/${id}`);
  }
  const merged = formDataFromIntake({ ...intake, exitStrategy } as unknown as Record<string, unknown>);
  const parsed = intakeFromFormData(merged);
  if (!parsed.ok) redirect(`/deals/${id}`);
  const stored = compsFromDealRow(row);
  const report = row.reportJson ? (JSON.parse(row.reportJson) as StoredAnalysis) : null;
  const comps =
    stored.length > 0
      ? stored
      : report?.kind === "report"
        ? [...report.kept, ...report.rejected]
        : [];
  const outcome = await analyzeDeal(parsed.intake, workspace.settings, new Date(), {
    comps,
    reuseComps: comps.length > 0 || parsed.intake.provider === "manual",
    curation: curationFromDealRow(row),
    synthetic: report?.kind === "report" ? report.synthetic : false,
    providerNotes: report?.kind === "report" ? report.parcelNotes : undefined,
  });
  await saveDeal({
    organizationId: workspace.organization.id,
    userId: workspace.user.id,
    intake: parsed,
    analysis: outcome.analysis,
    comps: outcome.comps.length ? outcome.comps : comps,
    curation: curationFromDealRow(row),
    dealId: id,
  });
  redirect(`/deals/${id}`);
}

function formDataFromIntake(intake: Record<string, unknown>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(intake)) {
    if (typeof value === "boolean") {
      if (value) formData.set(key, "on");
    } else if (value != null) {
      formData.set(key, String(value));
    }
  }
  return formData;
}

function parseMoneyOrNull(raw: string): number | null | undefined {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000) return undefined;
  return value;
}

export async function updateDealPipelineAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workspace = await requireWorkspace();
  if (!canUpdateDeal(workspace.role)) return { error: "You cannot update deals in this workspace." };
  const id = String(formData.get("dealId") || "");
  const row = await getDeal(workspace.organization.id, id);
  if (!row) return { error: "That deal is not in this workspace." };

  const statusRaw = String(formData.get("status") || "");
  const status = isPipelineStatus(statusRaw) ? statusRaw : normalizePipelineStatus(row.status);
  const notes = String(formData.get("notes") || "").slice(0, 4000);
  const asking = parseMoneyOrNull(String(formData.get("sellerAskingPrice") || ""));
  if (asking === undefined) return { error: "Seller asking price needs to be blank or a positive amount." };

  let intakeJson = row.intakeJson;
  try {
    const intake = JSON.parse(row.intakeJson) as DealIntake;
    intake.askingPrice = asking;
    intakeJson = JSON.stringify(intake);
  } catch {
    // Keep the stored intake if it cannot be parsed; the asking column still updates.
  }

  await updateDeal(workspace.organization.id, id, {
    status,
    notes,
    sellerAskingPrice: asking,
    intakeJson,
    updatedAt: new Date(),
  });
  redirect(`/deals/${id}?saved=1`);
}

export async function updateDealStatusAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  if (!canUpdateDeal(workspace.role)) redirect("/deals");
  const id = String(formData.get("dealId") || "");
  const statusRaw = String(formData.get("status") || "");
  const row = await getDeal(workspace.organization.id, id);
  if (row && isPipelineStatus(statusRaw)) {
    await updateDeal(workspace.organization.id, id, {
      status: statusRaw,
      updatedAt: new Date(),
    });
  }
  redirect("/deals");
}

export async function deleteDealAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  if (formData.get("confirmDelete") !== "1") redirect(`/deals/${id}`);
  const row = await getDeal(workspace.organization.id, id);
  if (row && canDeleteDeal(workspace.role, workspace.user.id, row.createdBy)) {
    await deleteDeal(workspace.organization.id, id);
  }
  redirect("/deals");
}

export interface BatchScreenState extends ActionState {
  results?: ScreenedParcel[];
  parseErrors?: string[];
  savedCount?: number;
}

export async function screenBatchAction(_prev: BatchScreenState, formData: FormData): Promise<BatchScreenState> {
  const workspace = await requireWorkspace();
  const parcelsCsv = String(formData.get("parcelsCsv") || "");
  const compsCsv = String(formData.get("compsCsv") || "");
  if (!parcelsCsv.trim()) return { error: "Upload a CSV of candidate parcels." };

  const parsed = parseParcelCsv(parcelsCsv);
  if (parsed.parcels.length === 0) {
    return { error: parsed.errors[0] || "No parcel rows could be read from that CSV.", parseErrors: parsed.errors };
  }

  const fallbackCounty = parsed.parcels.find((parcel) => parcel.county)?.county ?? "";
  const fallbackState = parsed.parcels.find((parcel) => parcel.state)?.state ?? "";
  const comps = compsCsv.trim()
    ? parseCountyCompsCsv(compsCsv, { county: fallbackCounty, state: fallbackState })
    : { comps: [], errors: [] };

  try {
    const results = await screenParcels(parsed.parcels, comps.comps, workspace.settings, new Date());
    return {
      results,
      parseErrors: [...parsed.errors, ...comps.errors],
    };
  } catch (error) {
    console.error(error);
    return { error: "The batch screen failed. No deals were saved." };
  }
}

export async function saveBatchDealsAction(_prev: BatchScreenState, formData: FormData): Promise<BatchScreenState> {
  const workspace = await requireWorkspace();
  if (!canUpdateDeal(workspace.role)) return { error: "You cannot save deals in this workspace." };

  const parcelsCsv = String(formData.get("parcelsCsv") || "");
  const compsCsv = String(formData.get("compsCsv") || "");
  if (!parcelsCsv.trim()) return { error: "Upload a CSV of candidate parcels and screen them before saving." };

  const parsed = parseParcelCsv(parcelsCsv);
  if (parsed.parcels.length === 0) {
    return { error: parsed.errors[0] || "No parcel rows could be read from that CSV.", parseErrors: parsed.errors };
  }
  const fallbackCounty = parsed.parcels.find((parcel) => parcel.county)?.county ?? "";
  const fallbackState = parsed.parcels.find((parcel) => parcel.state)?.state ?? "";
  const comps = compsCsv.trim()
    ? parseCountyCompsCsv(compsCsv, { county: fallbackCounty, state: fallbackState })
    : { comps: [], errors: [] };

  let rows: ScreenedParcel[] = [];
  try {
    rows = await screenParcels(parsed.parcels, comps.comps, workspace.settings, new Date());
  } catch (error) {
    console.error(error);
    return { error: "The batch could not be re-screened, so nothing was saved." };
  }

  const selected = new Set(formData.getAll("saveRow").map((value) => String(value)));
  const savePassing = formData.get("savePassing") === "1";
  const toSave = rows.filter((row) => {
    const key = String(row.parcel.rowNumber);
    if (savePassing) return row.passing;
    return selected.has(key);
  });
  if (toSave.length === 0) {
    return {
      error: savePassing
        ? "No passing deals in this screen. Select rows to save, or lower a seller asking price to at or below walk-away."
        : "Select at least one row, or save the passing deals.",
      results: rows,
    };
  }

  const existing = await listDeals(workspace.organization.id);
  const existingKeys = new Set(
    existing.map((item) => (item.apn.trim() ? `apn:${item.apn.trim().toLowerCase()}` : `addr:${item.address.trim().toLowerCase()}`)),
  );

  const now = new Date();
  let savedCount = 0;
  let skippedCount = 0;
  for (const row of toSave) {
    const key = row.parcel.apn.trim()
      ? `apn:${row.parcel.apn.trim().toLowerCase()}`
      : `addr:${row.parcel.address.trim().toLowerCase()}`;
    if (existingKeys.has(key)) {
      skippedCount += 1;
      continue;
    }
    existingKeys.add(key);
    const intake = {
      address: row.parcel.address,
      apn: row.parcel.apn,
      county: row.parcel.county,
      state: row.parcel.state,
      acres: row.parcel.acres,
      exitStrategy: row.parcel.exitStrategy,
      roadAccess: row.parcel.roadAccess,
      power: false,
      water: false,
      sewer: false,
      flood: row.parcel.flood,
      floodPct: row.parcel.floodPct,
      zoning: "",
      hoa: "unknown" as const,
      backTaxes: row.parcel.backTaxes,
      liens: 0,
      mortgage: 0,
      askingPrice: row.parcel.askingPrice,
      timeline: "",
      whySelling: "",
      ownerType: "person" as const,
      survey: "unknown" as const,
      clearTitle: "unknown" as const,
      provider: "manual" as const,
    };
    const analysis = row.analysis;
    const offer = analysis.kind === "report" ? analysis.offer : null;
    await db.insert(deal).values({
      id: crypto.randomUUID(),
      organizationId: workspace.organization.id,
      createdBy: workspace.user.id,
      address: intake.address,
      apn: intake.apn,
      county: intake.county,
      state: intake.state,
      acres: intake.acres,
      exitStrategy: intake.exitStrategy,
      intakeJson: JSON.stringify(intake),
      reportJson: JSON.stringify(analysis),
      compsJson: JSON.stringify(row.comps),
      curationJson: JSON.stringify(EMPTY_CURATION),
      targetOffer: offer?.target ?? null,
      walkAwayOffer: offer?.walkAway ?? null,
      confidence: analysis.kind === "report" ? analysis.confidence : null,
      status: pipelineStatusFromAnalysis(analysis.kind === "stub" ? "stub" : "report"),
      notes: "",
      sellerAskingPrice: intake.askingPrice,
      createdAt: now,
      updatedAt: now,
    });
    savedCount += 1;
  }

  if (savedCount === 0 && skippedCount > 0) {
    return {
      results: rows,
      savedCount: 0,
      error: `Those parcels are already in this workspace (${skippedCount} skipped).`,
    };
  }
  return { results: rows, savedCount };
}

export async function saveSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workspace = await requireWorkspace();
  if (!canManageWorkspace(workspace.role)) return { error: "Only an owner or admin can change workspace settings." };
  const parsed = settingsFromFormData(formData);
  if (!parsed.ok) return { error: parsed.error };
  const now = new Date();
  await db.update(organization).set({ name: parsed.name }).where(eq(organization.id, workspace.organization.id));
  await db
    .update(orgSettings)
    .set({ settingsJson: JSON.stringify(parsed.settings), updatedAt: now })
    .where(eq(orgSettings.organizationId, workspace.organization.id));
  redirect("/settings?saved=1");
}

export async function resetSettingsAction(): Promise<void> {
  const workspace = await requireWorkspace();
  if (!canManageWorkspace(workspace.role)) redirect("/settings");
  await db
    .update(orgSettings)
    .set({ settingsJson: JSON.stringify(DEFAULT_SETTINGS), updatedAt: new Date() })
    .where(eq(orgSettings.organizationId, workspace.organization.id));
  redirect("/settings?reset=1");
}

export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const target = String(formData.get("organizationId") || "");
  // Only workspaces the user belongs to can be selected.
  if (workspace.workspaces.some((item) => item.id === target)) await rememberOrg(target);
  redirect("/deals");
}

export async function createInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workspace = await requireWorkspace();
  if (!canManageWorkspace(workspace.role)) return { error: "Only an owner or admin can invite people." };
  const result = await createInvite({
    organizationId: workspace.organization.id,
    invitedBy: workspace.user.id,
    actorRole: workspace.role,
    email: String(formData.get("email") || ""),
    role: String(formData.get("role") || "member"),
  });
  if (!result.ok) return { error: result.error };
  return { inviteLink: `${appBaseUrl()}/invite/${result.token}` };
}

export async function revokeInviteAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  if (canManageWorkspace(workspace.role)) {
    await revokeInvite(workspace.organization.id, String(formData.get("inviteId") || ""));
  }
  redirect("/team");
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  await removeMember({
    organizationId: workspace.organization.id,
    actorId: workspace.user.id,
    actorRole: workspace.role,
    targetUserId: String(formData.get("userId") || ""),
  });
  redirect("/team");
}

function hideOffersFromForm(formData: FormData): boolean {
  return String(formData.get("hideOffers") || "") === "1";
}

export async function enableDealShareAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  if (!canShareDeal(workspace.role)) redirect(`/deals/${id}`);
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  await enableDealShare(workspace.organization.id, id, hideOffersFromForm(formData));
  redirect(`/deals/${id}`);
}

export async function updateDealShareAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  if (!canShareDeal(workspace.role)) redirect(`/deals/${id}`);
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  await setDealShareHideOffers(workspace.organization.id, id, hideOffersFromForm(formData));
  redirect(`/deals/${id}`);
}

export async function regenerateDealShareAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  if (!canShareDeal(workspace.role)) redirect(`/deals/${id}`);
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  await regenerateDealShare(workspace.organization.id, id, hideOffersFromForm(formData));
  redirect(`/deals/${id}`);
}

export async function revokeDealShareAction(formData: FormData): Promise<void> {
  const workspace = await requireWorkspace();
  const id = String(formData.get("dealId") || "");
  if (!canShareDeal(workspace.role)) redirect(`/deals/${id}`);
  const row = await getDeal(workspace.organization.id, id);
  if (!row) redirect("/deals");
  await revokeDealShare(workspace.organization.id, id);
  redirect(`/deals/${id}`);
}

export async function acceptInviteAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") || "");
  const session = await currentSession();
  if (!session) redirect(`/login`);
  const limited = await consumeRateLimit(`action:invite:ip:${await clientIp()}`, LIMITS.inviteAcceptPerIp);
  if (!limited.allowed) redirect(`/invite/${token}?error=rate`);
  const result = await acceptInvite({ token, userId: session.user.id, userEmail: session.user.email });
  if (!result.ok) redirect(`/invite/${token}?error=${result.reason}`);
  await rememberOrg(result.organizationId);
  redirect("/deals");
}

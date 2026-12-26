import { and, desc, eq } from "drizzle-orm";
import { db } from "./db";
import { deal } from "./db/schema";
import type { Db } from "./db/types";
import { marketValueFromReport, sellerAskingFromDeal, type DealListRow } from "./pipeline";

/**
 * Every deal query takes the organization id and filters on it. This module is
 * the only place deals are read, updated, or deleted, so tenant scoping lives
 * in one spot.
 */

export async function listDeals(organizationId: string, database: Db = db): Promise<DealListRow[]> {
  // The list never shows the stored intake, so that JSON blob stays in the
  // database. reportJson is read only to pull market value for the pipeline
  // table and CSV export.
  const rows = await database
    .select({
      id: deal.id,
      address: deal.address,
      apn: deal.apn,
      county: deal.county,
      state: deal.state,
      acres: deal.acres,
      exitStrategy: deal.exitStrategy,
      targetOffer: deal.targetOffer,
      walkAwayOffer: deal.walkAwayOffer,
      confidence: deal.confidence,
      status: deal.status,
      notes: deal.notes,
      sellerAskingPrice: deal.sellerAskingPrice,
      intakeJson: deal.intakeJson,
      reportJson: deal.reportJson,
      updatedAt: deal.updatedAt,
    })
    .from(deal)
    .where(eq(deal.organizationId, organizationId))
    .orderBy(desc(deal.updatedAt));

  return rows.map((row) => ({
    id: row.id,
    address: row.address,
    apn: row.apn,
    county: row.county,
    state: row.state,
    acres: row.acres,
    exitStrategy: row.exitStrategy,
    targetOffer: row.targetOffer,
    walkAwayOffer: row.walkAwayOffer,
    confidence: row.confidence,
    status: row.status,
    notes: row.notes ?? "",
    sellerAskingPrice: sellerAskingFromDeal(row),
    marketValue: marketValueFromReport(row.reportJson),
    updatedAt: row.updatedAt,
  }));
}

export async function getDeal(organizationId: string, id: string, database: Db = db) {
  const [row] = await database
    .select()
    .from(deal)
    .where(and(eq(deal.id, id), eq(deal.organizationId, organizationId)))
    .limit(1);
  return row ?? null;
}

export async function deleteDeal(organizationId: string, id: string, database: Db = db) {
  await database.delete(deal).where(and(eq(deal.id, id), eq(deal.organizationId, organizationId)));
}

export async function updateDeal(
  organizationId: string,
  id: string,
  values: Partial<typeof deal.$inferInsert>,
  database: Db = db,
) {
  await database
    .update(deal)
    .set(values)
    .where(and(eq(deal.id, id), eq(deal.organizationId, organizationId)));
}

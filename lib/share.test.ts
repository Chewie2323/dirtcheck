import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { analyzeIntake } from "./analyze";
import * as schema from "./db/schema";
import type { Db } from "./db/types";
import { provisionWorkspace } from "./provision";
import { SAMPLE_PARCELS } from "./samples";
import { DEFAULT_SETTINGS } from "./settings";
import {
  enableDealShare,
  findSharedDeal,
  generateShareToken,
  getDealShareState,
  isShareToken,
  packetOfferView,
  publicPacketContainsNotes,
  redactAnalysisOffers,
  regenerateDealShare,
  revokeDealShare,
  setDealShareHideOffers,
} from "./share";

let client: PGlite;
let db: Db;

async function addUser(email: string): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  await db.insert(schema.user).values({ id, name: email.split("@")[0], email, emailVerified: false, createdAt: now, updatedAt: now });
  return id;
}

async function addAnalyzedDeal(organizationId: string, createdBy: string, notes: string): Promise<string> {
  const sample = SAMPLE_PARCELS[0];
  const analysis = await analyzeIntake(sample.intake, DEFAULT_SETTINGS, new Date("2026-11-05T12:00:00Z"));
  const id = randomUUID();
  const now = new Date();
  const offer = analysis.kind === "report" ? analysis.offer : null;
  await db.insert(schema.deal).values({
    id,
    organizationId,
    createdBy,
    address: sample.intake.address,
    apn: sample.intake.apn,
    county: sample.intake.county,
    state: sample.intake.state,
    acres: sample.intake.acres,
    exitStrategy: sample.intake.exitStrategy,
    intakeJson: JSON.stringify(sample.intake),
    reportJson: JSON.stringify(analysis),
    compsJson: "[]",
    curationJson: "{}",
    targetOffer: offer?.target ?? null,
    walkAwayOffer: offer?.walkAway ?? null,
    confidence: analysis.kind === "report" ? analysis.confidence : null,
    status: "underwritten",
    notes,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

describe("share tokens", () => {
  it("generates unguessable URL-safe tokens and rejects junk", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    assert.equal(isShareToken(a), true);
    assert.equal(isShareToken(b), true);
    assert.notEqual(a, b);
    assert.equal(a.length, 43);
    assert.equal(isShareToken("short"), false);
    assert.equal(isShareToken("../etc/passwd"), false);
    assert.equal(isShareToken("A".repeat(43) + "!"), false);
    assert.equal(isShareToken(""), false);
  });
});

describe("offer-price redaction", () => {
  it("keeps market value and comps, and strips offer prices when hiding offers", async () => {
    const sample = SAMPLE_PARCELS[0];
    const analysis = await analyzeIntake(sample.intake, DEFAULT_SETTINGS, new Date("2026-11-05T12:00:00Z"));
    assert.equal(analysis.kind, "report");
    if (analysis.kind !== "report") return;

    const full = packetOfferView(analysis, sample.intake, false);
    assert.equal(full.showOfferPrices, true);
    assert.equal(full.showFourExits, true);
    assert.equal(full.marketValue, 38700);
    assert.equal(full.target, 10923);
    assert.equal(full.walkAway, 12850);
    assert.equal(full.exits.length, 4);

    assert.equal(analysis.flags.some((flag) => /seller'?s ask/i.test(flag.text)), true);
    const hidden = packetOfferView(analysis, sample.intake, true);
    assert.equal(hidden.showOfferPrices, false);
    assert.equal(hidden.showFourExits, false);
    assert.equal(hidden.marketValue, 38700);
    assert.equal(hidden.target, null);
    assert.equal(hidden.walkAway, null);
    assert.deepEqual(hidden.exits, []);

    const redacted = redactAnalysisOffers(analysis, true);
    assert.equal(redacted.kind, "report");
    if (redacted.kind !== "report") return;
    assert.equal(redacted.offer.marketValue, 38700);
    assert.equal(redacted.offer.target, null);
    assert.equal(redacted.offer.walkAway, null);
    assert.equal(redacted.kept.length, analysis.kept.length);
    assert.equal(redacted.exits.length, 0);
    const blob = JSON.stringify(redacted);
    assert.equal(blob.includes("10923"), false);
    assert.equal(blob.includes("12850"), false);
    assert.equal(redacted.flags.some((flag) => /walk-away|seller'?s ask/i.test(flag.text)), false);
  });
});

describe("share links on a real Postgres schema", () => {
  before(async () => {
    client = new PGlite();
    db = drizzle(client, { schema }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  });
  after(async () => {
    await client.close();
  });

  it("enables, looks up, hides offers, regenerates, and revokes without leaking notes", async () => {
    const alice = await addUser("share-alice@a.test");
    const bob = await addUser("share-bob@b.test");
    const orgA = await provisionWorkspace(alice, "Alice Land", db);
    const orgB = await provisionWorkspace(bob, "Bob Land", db);
    const secret = "Seller will take 9k if we close Friday";
    const dealA = await addAnalyzedDeal(orgA, alice, secret);
    await addAnalyzedDeal(orgB, bob, "Bob private note");

    assert.equal(await getDealShareState(orgB, dealA, db), null, "B cannot read A's share state");
    assert.equal(await enableDealShare(orgB, dealA, false, db), null, "B cannot enable A's share");

    const enabled = await enableDealShare(orgA, dealA, false, db);
    assert.ok(enabled?.enabled);
    assert.ok(enabled?.token);
    if (!enabled?.token) return;
    assert.equal(isShareToken(enabled.token), true);

    const found = await findSharedDeal(enabled.token, db);
    assert.ok(found);
    assert.equal(found?.dealId, dealA);
    assert.equal(found?.workspaceName, "Alice Land");
    assert.equal(found?.hideOffers, false);
    assert.equal(publicPacketContainsNotes(found, secret), false, "public lookup must not include notes");
    assert.equal("notes" in (found ?? {}), false);

    const hidden = await setDealShareHideOffers(orgA, dealA, true, db);
    assert.equal(hidden?.hideOffers, true);
    assert.equal(hidden?.token, enabled.token, "hiding offers keeps the same link");
    assert.equal((await findSharedDeal(enabled.token, db))?.hideOffers, true);

    const regenerated = await regenerateDealShare(orgA, dealA, true, db);
    assert.ok(regenerated?.token);
    if (!regenerated?.token) return;
    assert.notEqual(regenerated.token, enabled.token);
    assert.equal(await findSharedDeal(enabled.token, db), null, "old token stops working");
    assert.equal((await findSharedDeal(regenerated.token, db))?.dealId, dealA);

    await revokeDealShare(orgB, dealA, db);
    assert.ok(await findSharedDeal(regenerated.token, db), "B cannot revoke A's link");

    await revokeDealShare(orgA, dealA, db);
    assert.equal(await findSharedDeal(regenerated.token, db), null);
    assert.equal((await getDealShareState(orgA, dealA, db))?.enabled, false);
    assert.equal(await findSharedDeal("not-a-real-token", db), null);
    assert.equal(await findSharedDeal(generateShareToken(), db), null);
  });
});

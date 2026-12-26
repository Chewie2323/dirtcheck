import {
  bigint,
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("createdAt", { withTimezone: true, mode: "date" }).notNull();
const updatedAt = () => timestamp("updatedAt", { withTimezone: true, mode: "date" }).notNull();

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "date" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ipAddress"),
    userAgent: text("userAgent"),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("accountId").notNull(),
    providerId: text("providerId").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true, mode: "date" }),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true, mode: "date" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("account_user").on(table.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "date" }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: createdAt(),
});

export const membership = pgTable(
  "membership",
  {
    id: text("id").primaryKey(),
    organizationId: text("organizationId")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("membership_org_user").on(table.organizationId, table.userId),
    // Every request looks a user's workspaces up by userId alone.
    index("membership_user").on(table.userId),
  ],
);

export const orgSettings = pgTable("org_settings", {
  organizationId: text("organizationId")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  settingsJson: text("settingsJson").notNull(),
  updatedAt: updatedAt(),
});

export const deal = pgTable(
  "deal",
  {
    id: text("id").primaryKey(),
    organizationId: text("organizationId")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: text("createdBy")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    apn: text("apn").notNull(),
    county: text("county").notNull(),
    state: text("state").notNull(),
    acres: numeric("acres", { precision: 12, scale: 4, mode: "number" }).notNull(),
    exitStrategy: text("exitStrategy").notNull(),
    intakeJson: text("intakeJson").notNull(),
    reportJson: text("reportJson"),
    compsJson: text("compsJson").notNull().default("[]"),
    curationJson: text("curationJson").notNull().default("{}"),
    targetOffer: numeric("targetOffer", { precision: 14, scale: 2, mode: "number" }),
    walkAwayOffer: numeric("walkAwayOffer", { precision: 14, scale: 2, mode: "number" }),
    confidence: text("confidence"),
    status: text("status").notNull().default("underwritten"),
    notes: text("notes").notNull().default(""),
    sellerAskingPrice: numeric("sellerAskingPrice", { precision: 14, scale: 2, mode: "number" }),
    /** Public read-only packet token. Null when sharing is off or revoked. */
    shareToken: text("shareToken"),
    shareEnabledAt: timestamp("shareEnabledAt", { withTimezone: true, mode: "date" }),
    /** When true, the public packet shows market value and comps only. */
    shareHideOffers: boolean("shareHideOffers").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("deal_org_updated").on(table.organizationId, table.updatedAt),
    uniqueIndex("deal_share_token").on(table.shareToken),
  ],
);

/**
 * Counters for rate limiting. Better Auth reads and writes this table for its
 * own routes (the name and columns are what it expects); lib/rate-limit.ts uses
 * it for the sign-in and sign-up server actions under keys of its own.
 */
export const rateLimit = pgTable("rateLimit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("lastRequest", { mode: "number" }).notNull(),
});

/** A pending invitation to join a workspace. Only a hash of the link token is stored. */
export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organizationId")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull(),
    tokenHash: text("tokenHash").notNull().unique(),
    invitedBy: text("invitedBy")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expiresAt", { withTimezone: true, mode: "date" }).notNull(),
    acceptedAt: timestamp("acceptedAt", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (table) => [index("invitation_org").on(table.organizationId)],
);

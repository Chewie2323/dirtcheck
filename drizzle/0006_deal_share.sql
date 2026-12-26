-- Revocable public share links for saved deal packets.
-- ADD COLUMN IF NOT EXISTS keeps this safe on databases that already have the
-- columns. Existing deals stay unshared: token and enabled-at stay null, and
-- offer hiding defaults to off.
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "shareToken" text;--> statement-breakpoint
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "shareEnabledAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "shareHideOffers" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deal_share_token" ON "deal" USING btree ("shareToken");

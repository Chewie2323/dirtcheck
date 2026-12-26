-- Pipeline fields for deal workflow. ADD COLUMN IF NOT EXISTS keeps this safe
-- on databases that already have the columns. Existing deals keep loading:
-- notes default to empty, seller asking stays optional, and analysis statuses
-- from earlier builds are mapped onto the pipeline.
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "sellerAskingPrice" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "deal" ALTER COLUMN "status" SET DEFAULT 'underwritten';--> statement-breakpoint
UPDATE "deal" SET "status" = 'new' WHERE "status" = 'stub';--> statement-breakpoint
UPDATE "deal" SET "status" = 'underwritten' WHERE "status" IN ('ready', 'review', 'withheld');--> statement-breakpoint
UPDATE "deal" SET "status" = 'underwritten' WHERE "status" NOT IN ('new', 'underwritten', 'offer_sent', 'under_contract', 'passed', 'closed');

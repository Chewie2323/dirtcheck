-- Persist imported/manual comps and reviewer include/exclude choices on each deal.
-- ADD COLUMN IF NOT EXISTS keeps this safe on databases that already have the columns,
-- and the defaults leave existing deals readable with no comps stored yet.
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "compsJson" text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "deal" ADD COLUMN IF NOT EXISTS "curationJson" text DEFAULT '{}' NOT NULL;

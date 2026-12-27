ALTER TABLE "role_grants" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "role_grants" ADD CONSTRAINT "role_grants_role" CHECK ("role_grants"."role" in ('division_head', 'head', 'admin'));--> statement-breakpoint
DROP TYPE "public"."grant_role";--> statement-breakpoint
-- Heads used to be anyone whose position was VP. They keep that as the head role.
INSERT INTO "role_grants" ("person_id", "officer_year_id", "role")
SELECT "person_id", "officer_year_id", 'head' FROM "positions" WHERE "position_code" = 'VP'
ON CONFLICT DO NOTHING;

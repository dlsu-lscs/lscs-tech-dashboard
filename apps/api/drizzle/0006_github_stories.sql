ALTER TABLE "blockers" ALTER COLUMN "opened_by_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "updates" ALTER COLUMN "author_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "blockers" ADD COLUMN "issue_url" text;--> statement-breakpoint
ALTER TABLE "deliverables" ADD COLUMN "github_closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "closed_via" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "closed_by_login" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "labels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "parent_id" bigint;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD COLUMN "base_branch" text;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD COLUMN "last_review_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD COLUMN "merged_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "issues_parent_id_index" ON "issues" USING btree ("parent_id");--> statement-breakpoint
-- Reads every repo in full once more, to fill in the new columns for what was read before.
UPDATE "repos" SET "synced_at" = NULL;

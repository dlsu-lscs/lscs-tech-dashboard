ALTER TABLE "follow_ups" DROP CONSTRAINT "one_follow_up_per_miss";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD COLUMN "kind" text DEFAULT 'missed' NOT NULL;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "one_follow_up_per_miss" UNIQUE("deliverable_id","due_on","kind");
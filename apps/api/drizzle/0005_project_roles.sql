ALTER TABLE "project_assignments" ADD COLUMN "tech_lead_id" uuid;--> statement-breakpoint
ALTER TABLE "project_assignments" ADD COLUMN "head_id" uuid;--> statement-breakpoint
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_tech_lead_id_people_id_fk" FOREIGN KEY ("tech_lead_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_head_id_people_id_fk" FOREIGN KEY ("head_id") REFERENCES "public"."people"("id") ON DELETE no action ON UPDATE no action;
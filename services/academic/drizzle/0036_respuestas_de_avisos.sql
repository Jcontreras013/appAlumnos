ALTER TABLE "announcement_acks" ADD COLUMN "answer" boolean;--> statement-breakpoint
ALTER TABLE "announcement_acks" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "response_kind" text DEFAULT 'enterado' NOT NULL;--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "student_id" uuid;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcements_student_idx" ON "announcements" USING btree ("student_id");--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_response_kind_check" CHECK ("announcements"."response_kind" in ('enterado', 'autorizacion', 'asistencia'));
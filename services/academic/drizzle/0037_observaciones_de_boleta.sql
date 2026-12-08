CREATE TABLE "report_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"text" text NOT NULL,
	"author_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_observations_student_period_key" UNIQUE("student_id","period_id"),
	CONSTRAINT "report_observations_text" CHECK (length("report_observations"."text") between 1 and 600)
);
--> statement-breakpoint
ALTER TABLE "report_observations" ADD CONSTRAINT "report_observations_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_observations" ADD CONSTRAINT "report_observations_period_fk" FOREIGN KEY ("school_id","period_id") REFERENCES "public"."grading_periods"("school_id","id") ON DELETE cascade ON UPDATE no action;
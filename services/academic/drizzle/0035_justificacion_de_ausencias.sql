CREATE TABLE "absence_excuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"section_id" uuid,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"submitted_by_user_id" uuid NOT NULL,
	"submitted_by_name" text NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_by_name" text,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"file_name" text,
	"file_content_type" text,
	"file_size" integer,
	"file_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "absence_excuses_status" CHECK ("absence_excuses"."status" in ('pendiente', 'aceptada', 'rechazada')),
	CONSTRAINT "absence_excuses_dates" CHECK ("absence_excuses"."to_date" >= "absence_excuses"."from_date")
);
--> statement-breakpoint
ALTER TABLE "absence_excuses" ADD CONSTRAINT "absence_excuses_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "absence_excuses_student_idx" ON "absence_excuses" USING btree ("school_id","student_id","from_date");--> statement-breakpoint
CREATE INDEX "absence_excuses_pending_idx" ON "absence_excuses" USING btree ("school_id","status","section_id");
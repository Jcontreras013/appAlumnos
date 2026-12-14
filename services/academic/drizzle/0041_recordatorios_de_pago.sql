CREATE TABLE "payment_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"automatic" boolean NOT NULL,
	"by_name" text,
	"accounts" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_reminders_kind" CHECK ("payment_reminders"."kind" in ('pago_proximo', 'pago_vencido'))
);
--> statement-breakpoint
ALTER TABLE "payment_settings" ADD COLUMN "reminders_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_settings" ADD COLUMN "reminder_days_before" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "reminder_before_on" date;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "reminder_overdue_on" date;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "overdue_reminders" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_reminders_student_idx" ON "payment_reminders" USING btree ("school_id","student_id","created_at");--> statement-breakpoint
CREATE INDEX "student_charges_pending_due_idx" ON "student_charges" USING btree ("due_on") WHERE "student_charges"."status" = 'pendiente';
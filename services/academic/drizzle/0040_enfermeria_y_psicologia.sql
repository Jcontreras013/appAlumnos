CREATE TABLE "counseling_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"kind" text NOT NULL,
	"summary" text NOT NULL,
	"agreements" text,
	"follow_up_on" date,
	"by_user_id" uuid NOT NULL,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counseling_notes_kind" CHECK ("counseling_notes"."kind" in ('entrevista_alumno', 'reunion_familia', 'seguimiento', 'derivacion_externa', 'otro'))
);
--> statement-breakpoint
CREATE TABLE "counseling_referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"by_user_id" uuid NOT NULL,
	"by_name" text NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"response" text,
	"attended_by_user_id" uuid,
	"attended_by_name" text,
	"attended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "counseling_referrals_status" CHECK ("counseling_referrals"."status" in ('pendiente', 'en_atencion', 'cerrada'))
);
--> statement-breakpoint
CREATE TABLE "nurse_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text NOT NULL,
	"care" text,
	"medication" text,
	"temperature" numeric(3, 1),
	"outcome" text NOT NULL,
	"family_notified" boolean DEFAULT false NOT NULL,
	"by_user_id" uuid NOT NULL,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nurse_visits_outcome" CHECK ("nurse_visits"."outcome" in ('regreso_a_clase', 'descanso', 'enviado_a_casa', 'referido', 'emergencia'))
);
--> statement-breakpoint
CREATE TABLE "student_health" (
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"blood_type" text,
	"allergies" text,
	"conditions" text,
	"medications" text,
	"emergency_name" text,
	"emergency_phone" text,
	"insurance" text,
	"doctor" text,
	"notes" text,
	"updated_by_user_id" uuid NOT NULL,
	"updated_by_name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_health_pk" PRIMARY KEY("school_id","student_id"),
	CONSTRAINT "student_health_blood_type" CHECK ("student_health"."blood_type" is null or "student_health"."blood_type" in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'))
);
--> statement-breakpoint
ALTER TABLE "counseling_notes" ADD CONSTRAINT "counseling_notes_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counseling_referrals" ADD CONSTRAINT "counseling_referrals_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nurse_visits" ADD CONSTRAINT "nurse_visits_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_health" ADD CONSTRAINT "student_health_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "counseling_notes_student_idx" ON "counseling_notes" USING btree ("school_id","student_id","session_date");--> statement-breakpoint
CREATE INDEX "counseling_referrals_status_idx" ON "counseling_referrals" USING btree ("school_id","status","created_at");--> statement-breakpoint
CREATE INDEX "counseling_referrals_by_idx" ON "counseling_referrals" USING btree ("school_id","by_user_id");--> statement-breakpoint
CREATE INDEX "nurse_visits_school_idx" ON "nurse_visits" USING btree ("school_id","occurred_at");--> statement-breakpoint
CREATE INDEX "nurse_visits_student_idx" ON "nurse_visits" USING btree ("student_id","occurred_at");
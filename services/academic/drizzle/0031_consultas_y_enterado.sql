CREATE TABLE "announcement_acks" (
	"school_id" uuid NOT NULL,
	"announcement_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"acked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcement_acks_pk" PRIMARY KEY("announcement_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "family_inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"topic" text NOT NULL,
	"body" text NOT NULL,
	"family_user_id" uuid NOT NULL,
	"family_name" text NOT NULL,
	"staff_user_id" uuid,
	"staff_name" text,
	"assignment_id" uuid,
	"subject_name" text,
	"with_direction" boolean DEFAULT false NOT NULL,
	"forwarded_at" timestamp with time zone,
	"forwarded_by_name" text,
	"forward_note" text,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"answer" text,
	"answered_by_user_id" uuid,
	"answered_by_name" text,
	"answered_at" timestamp with time zone,
	"meeting_at" timestamp with time zone,
	"meeting_place" text,
	"family_seen_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"cancelled_by_family" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_inquiries_kind" CHECK ("family_inquiries"."kind" in ('pregunta', 'cita')),
	CONSTRAINT "family_inquiries_topic" CHECK ("family_inquiries"."topic" in ('notas', 'tareas', 'asistencia', 'conducta', 'otro')),
	CONSTRAINT "family_inquiries_status" CHECK ("family_inquiries"."status" in ('pendiente', 'respondida', 'cancelada')),
	CONSTRAINT "family_inquiries_place" CHECK ("family_inquiries"."meeting_place" is null or "family_inquiries"."meeting_place" in ('centro', 'llamada', 'videollamada')),
	CONSTRAINT "family_inquiries_target" CHECK ("family_inquiries"."staff_user_id" is not null or "family_inquiries"."with_direction")
);
--> statement-breakpoint
ALTER TABLE "announcements" ADD COLUMN "requires_ack" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "announcement_acks" ADD CONSTRAINT "announcement_acks_announcement_fk" FOREIGN KEY ("school_id","announcement_id") REFERENCES "public"."announcements"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_inquiries" ADD CONSTRAINT "family_inquiries_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "family_inquiries_staff_idx" ON "family_inquiries" USING btree ("school_id","staff_user_id","status");--> statement-breakpoint
CREATE INDEX "family_inquiries_family_idx" ON "family_inquiries" USING btree ("school_id","family_user_id","created_at");--> statement-breakpoint
CREATE INDEX "family_inquiries_direction_idx" ON "family_inquiries" USING btree ("school_id","with_direction","status");
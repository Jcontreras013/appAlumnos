CREATE TABLE "admission_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"code" text NOT NULL,
	"school_year_id" uuid NOT NULL,
	"grade_id" uuid NOT NULL,
	"status" text DEFAULT 'recibida' NOT NULL,
	"first_names" text NOT NULL,
	"last_names" text NOT NULL,
	"birth_date" date NOT NULL,
	"sex" "sex" NOT NULL,
	"national_id" text,
	"previous_school" text,
	"medical_notes" text,
	"notes" text,
	"guardian_name" text NOT NULL,
	"guardian_national_id" text,
	"guardian_phone" text NOT NULL,
	"guardian_email" text,
	"guardian_relationship" "relationship" NOT NULL,
	"family_message" text,
	"staff_notes" text,
	"decided_by_user_id" uuid,
	"decided_by_name" text,
	"decided_at" timestamp with time zone,
	"student_id" uuid,
	"upload_token_hash" text,
	"upload_token_expires_at" timestamp with time zone,
	"failed_lookups" integer DEFAULT 0 NOT NULL,
	"lookup_locked_until" timestamp with time zone,
	"source_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admission_applications_tenant_key" UNIQUE("school_id","id"),
	CONSTRAINT "admission_applications_code_unique" UNIQUE("school_id","code"),
	CONSTRAINT "admission_applications_status" CHECK ("admission_applications"."status" in ('recibida', 'en_revision', 'aceptada', 'en_espera', 'rechazada', 'matriculada'))
);
--> statement-breakpoint
CREATE TABLE "admission_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admission_documents_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "admission_documents_kind" CHECK ("admission_documents"."kind" in ('partida', 'identidad', 'boleta', 'foto', 'otro'))
);
--> statement-breakpoint
CREATE TABLE "admission_settings" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"school_year_id" uuid,
	"grade_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"intro" text,
	"requirements" text,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_grade_fk" FOREIGN KEY ("school_id","grade_id") REFERENCES "public"."grades"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_year_fk" FOREIGN KEY ("school_id","school_year_id") REFERENCES "public"."school_years"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admission_documents" ADD CONSTRAINT "admission_documents_application_fk" FOREIGN KEY ("school_id","application_id") REFERENCES "public"."admission_applications"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admission_applications_status_idx" ON "admission_applications" USING btree ("school_id","status","created_at");--> statement-breakpoint
CREATE INDEX "admission_applications_source_idx" ON "admission_applications" USING btree ("school_id","source_hash","created_at");--> statement-breakpoint
CREATE INDEX "admission_documents_application_idx" ON "admission_documents" USING btree ("application_id");
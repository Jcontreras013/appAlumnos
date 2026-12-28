CREATE TABLE "platform_school_contacts" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"contact_name" text,
	"contact_phone" text,
	"contact_email" text,
	"city" text,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_school_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"body" text NOT NULL,
	"author_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "platform_school_notes_school_idx" ON "platform_school_notes" USING btree ("school_id","created_at");
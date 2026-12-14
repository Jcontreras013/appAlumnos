ALTER TABLE "refresh_tokens" ADD COLUMN "support_school_id" uuid;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD COLUMN "support_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_support_school_id_schools_id_fk" FOREIGN KEY ("support_school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;
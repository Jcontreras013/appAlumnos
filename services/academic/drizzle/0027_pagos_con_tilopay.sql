ALTER TABLE "payment_settings" ADD COLUMN "api_key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_settings" ADD COLUMN "api_user" text NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_settings" ADD COLUMN "password_encrypted" text;
ALTER TABLE "payments" DROP CONSTRAINT "payments_status";--> statement-breakpoint
ALTER TABLE "payment_settings" ALTER COLUMN "api_key" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "payment_settings" ALTER COLUMN "api_user" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "payment_settings" ADD COLUMN "bank_info" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "bank" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "proof_key" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "proof_name" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "proof_type" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "proof_size" integer;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_by_name" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reject_reason" text;--> statement-breakpoint
CREATE INDEX "payments_status_idx" ON "payments" USING btree ("school_id","status");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_status" CHECK ("payments"."status" in ('pendiente', 'reportado', 'confirmado', 'rechazado', 'fallido', 'anulado'));
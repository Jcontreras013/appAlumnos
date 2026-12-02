ALTER TYPE "public"."transfer_status" ADD VALUE 'rechazado';--> statement-breakpoint
ALTER TYPE "public"."transfer_status" ADD VALUE 'externo';--> statement-breakpoint
ALTER TABLE "student_transfers" ALTER COLUMN "to_school_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD COLUMN "reject_reason" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "previous_school" text;
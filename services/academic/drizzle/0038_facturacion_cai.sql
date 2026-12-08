CREATE TABLE "fiscal_ranges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"doc_type" text DEFAULT '01' NOT NULL,
	"cai" text NOT NULL,
	"establishment" text NOT NULL,
	"emission_point" text NOT NULL,
	"range_from" integer NOT NULL,
	"range_to" integer NOT NULL,
	"deadline" date NOT NULL,
	"next_number" integer NOT NULL,
	"retired_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fiscal_ranges_tenant_key" UNIQUE("school_id","id"),
	CONSTRAINT "fiscal_ranges_cai_unique" UNIQUE("school_id","cai"),
	CONSTRAINT "fiscal_ranges_bounds" CHECK ("fiscal_ranges"."range_from" >= 1 and "fiscal_ranges"."range_to" >= "fiscal_ranges"."range_from"),
	CONSTRAINT "fiscal_ranges_next" CHECK ("fiscal_ranges"."next_number" >= "fiscal_ranges"."range_from" and "fiscal_ranges"."next_number" <= "fiscal_ranges"."range_to" + 1)
);
--> statement-breakpoint
CREATE TABLE "fiscal_settings" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"auto_issue" boolean DEFAULT true NOT NULL,
	"rtn" text NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text,
	"address" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"range_id" uuid NOT NULL,
	"payment_id" uuid,
	"student_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"full_number" text NOT NULL,
	"cai" text NOT NULL,
	"range_from" text NOT NULL,
	"range_to" text NOT NULL,
	"deadline" date NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"issuer" jsonb NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_rtn" text,
	"student_name" text NOT NULL,
	"lines" jsonb NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"exempt_cents" integer DEFAULT 0 NOT NULL,
	"exonerated_cents" integer DEFAULT 0 NOT NULL,
	"taxed15_cents" integer DEFAULT 0 NOT NULL,
	"taxed18_cents" integer DEFAULT 0 NOT NULL,
	"isv15_cents" integer DEFAULT 0 NOT NULL,
	"isv18_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer NOT NULL,
	"exempt_order" text,
	"exonerated_record" text,
	"sag_record" text,
	"status" text DEFAULT 'emitida' NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"voided_by_name" text,
	"by_user_id" uuid,
	"by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_unique" UNIQUE("range_id","number"),
	CONSTRAINT "invoices_status" CHECK ("invoices"."status" in ('emitida', 'anulada'))
);
--> statement-breakpoint
ALTER TABLE "fee_items" ADD COLUMN "tax_kind" text DEFAULT 'exento' NOT NULL;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "billing_name" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "billing_rtn" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_range_fk" FOREIGN KEY ("school_id","range_id") REFERENCES "public"."fiscal_ranges"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fiscal_ranges_school_idx" ON "fiscal_ranges" USING btree ("school_id","created_at");--> statement-breakpoint
CREATE INDEX "invoices_school_idx" ON "invoices" USING btree ("school_id","issued_at");--> statement-breakpoint
CREATE INDEX "invoices_payment_idx" ON "invoices" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_payment_active" ON "invoices" USING btree ("payment_id") WHERE "invoices"."status" = 'emitida' and "invoices"."payment_id" is not null;--> statement-breakpoint
ALTER TABLE "fee_items" ADD CONSTRAINT "fee_items_tax_kind" CHECK ("fee_items"."tax_kind" in ('exento', 'gravado15', 'gravado18'));
CREATE TABLE "platform_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"period" text NOT NULL,
	"students" integer NOT NULL,
	"price_cents" integer NOT NULL,
	"total_cents" bigint NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"paid_on" date,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_charges_school_period" UNIQUE("school_id","period"),
	CONSTRAINT "platform_charges_status" CHECK ("platform_charges"."status" in ('pendiente', 'pagado')),
	CONSTRAINT "platform_charges_period_format" CHECK ("platform_charges"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "platform_charges_paid_on" CHECK (("platform_charges"."status" = 'pagado') = ("platform_charges"."paid_on" is not null))
);
--> statement-breakpoint
CREATE TABLE "platform_prices" (
	"school_id" uuid PRIMARY KEY NOT NULL,
	"price_cents" integer NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_prices_positive" CHECK ("platform_prices"."price_cents" > 0)
);
--> statement-breakpoint
CREATE INDEX "platform_charges_period_idx" ON "platform_charges" USING btree ("period");
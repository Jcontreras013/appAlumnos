CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"muted" text[] DEFAULT '{}'::text[] NOT NULL,
	"from_hour" integer DEFAULT 6 NOT NULL,
	"to_hour" integer DEFAULT 19 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_hours" CHECK ("notification_preferences"."from_hour" >= 0 and "notification_preferences"."to_hour" <= 24 and "notification_preferences"."to_hour" > "notification_preferences"."from_hour")
);
--> statement-breakpoint
ALTER TABLE "push_notices" DROP CONSTRAINT "push_notices_kind_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_notices" ADD CONSTRAINT "push_notices_kind_check" CHECK ("push_notices"."kind" in ('consulta_nueva', 'consulta_respondida', 'cita_cancelada', 'aviso', 'justificacion_nueva', 'justificacion_revisada', 'resumen_semanal'));
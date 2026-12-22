CREATE TABLE "class_discussions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"activity_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"due_at" timestamp with time zone,
	"reply_first" boolean DEFAULT false NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"closed_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_discussions_tenant_key" UNIQUE("school_id","id")
);
--> statement-breakpoint
CREATE TABLE "discussion_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"discussion_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"feedback" text,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_feedback_one_per_student" UNIQUE("discussion_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "discussion_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"discussion_id" uuid NOT NULL,
	"parent_id" uuid,
	"author_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"author_role" text NOT NULL,
	"student_id" uuid,
	"body" text,
	"deleted_at" timestamp with time zone,
	"deleted_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_replies_tenant_key" UNIQUE("school_id","id"),
	CONSTRAINT "discussion_replies_role" CHECK ("discussion_replies"."author_role" in ('maestro', 'alumno')),
	CONSTRAINT "discussion_replies_student" CHECK (("discussion_replies"."author_role" = 'alumno') = ("discussion_replies"."student_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "class_discussions" ADD CONSTRAINT "class_discussions_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_discussions" ADD CONSTRAINT "class_discussions_assignment_fk" FOREIGN KEY ("school_id","assignment_id") REFERENCES "public"."teaching_assignments"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_feedback" ADD CONSTRAINT "discussion_feedback_discussion_fk" FOREIGN KEY ("school_id","discussion_id") REFERENCES "public"."class_discussions"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_feedback" ADD CONSTRAINT "discussion_feedback_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_discussion_fk" FOREIGN KEY ("school_id","discussion_id") REFERENCES "public"."class_discussions"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_parent_fk" FOREIGN KEY ("school_id","parent_id") REFERENCES "public"."discussion_replies"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_student_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."students"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "class_discussions_assignment_idx" ON "class_discussions" USING btree ("assignment_id","created_at");--> statement-breakpoint
CREATE INDEX "discussion_replies_discussion_idx" ON "discussion_replies" USING btree ("discussion_id","created_at");
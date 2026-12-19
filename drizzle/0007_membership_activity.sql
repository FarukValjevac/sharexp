CREATE TABLE "membership_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"subject_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_activity_kind" CHECK ("membership_activity"."kind" in ('joined', 'left', 'removed', 'invite_revoked')),
	CONSTRAINT "membership_activity_subject" CHECK (("membership_activity"."kind" = 'removed') = ("membership_activity"."subject_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "membership_activity" ADD CONSTRAINT "membership_activity_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_activity" ADD CONSTRAINT "membership_activity_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_activity" ADD CONSTRAINT "membership_activity_subject_id_users_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_activity_group_id_created_at_idx" ON "membership_activity" USING btree ("group_id","created_at");--> statement-breakpoint
-- Earlier leaves, removals and revocations were not recorded: backfill one join per current member.
INSERT INTO "membership_activity" ("group_id", "kind", "actor_id", "created_at") SELECT "group_id", 'joined', "user_id", "joined_at" FROM "group_members";
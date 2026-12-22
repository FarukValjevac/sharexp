-- Links that exist already get 7 days from this migration on. The default only fills those rows; the app sets the value for new ones.
ALTER TABLE "group_invites" ADD COLUMN "expires_at" timestamp with time zone DEFAULT now() + interval '7 days' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_invites" ALTER COLUMN "expires_at" DROP DEFAULT;

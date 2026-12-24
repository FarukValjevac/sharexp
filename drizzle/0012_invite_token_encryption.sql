-- SQL cannot encrypt with the app's key, so links that exist already are revoked: opening a group creates a new one.
-- The hash is the one of `hashToken`, so an old link is still found and answered as no longer valid.
ALTER TABLE "group_invites" ADD COLUMN "token_hash" text;--> statement-breakpoint
ALTER TABLE "group_invites" ADD COLUMN "token_encrypted" text;--> statement-breakpoint
UPDATE "group_invites" SET
	"token_hash" = encode(sha256(convert_to("token", 'UTF8')), 'hex'),
	"token_encrypted" = '',
	"revoked_at" = coalesce("revoked_at", now());--> statement-breakpoint
ALTER TABLE "group_invites" ALTER COLUMN "token_hash" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "group_invites" ALTER COLUMN "token_encrypted" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "group_invites" DROP COLUMN "token";--> statement-breakpoint
ALTER TABLE "group_invites" ADD CONSTRAINT "group_invites_token_hash_unique" UNIQUE("token_hash");

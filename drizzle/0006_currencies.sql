CREATE TABLE "exchange_rates" (
	"rate_date" date NOT NULL,
	"currency" char(3) NOT NULL,
	"per_eur" numeric NOT NULL,
	CONSTRAINT "exchange_rates_rate_date_currency_pk" PRIMARY KEY("rate_date","currency"),
	CONSTRAINT "exchange_rates_currency_code" CHECK ("exchange_rates"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "exchange_rates_per_eur_positive" CHECK ("exchange_rates"."per_eur" > 0)
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "original_amount_minor" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "original_currency" char(3);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "rate_date" date;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "from_per_eur" numeric;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "to_per_eur" numeric;--> statement-breakpoint
-- Existing expenses were all entered in the group's home currency: unconverted, rates 1.
UPDATE "expenses" SET "original_amount_minor" = "amount_minor", "original_currency" = "currency", "rate_date" = "spent_on", "from_per_eur" = 1, "to_per_eur" = 1;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "original_amount_minor" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "original_currency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "rate_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "from_per_eur" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "to_per_eur" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_original_amount_range" CHECK ("expenses"."original_amount_minor" between 1 and 1000000000);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_original_currency_code" CHECK ("expenses"."original_currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_rate_date_not_after_spent_on" CHECK ("expenses"."rate_date" <= "expenses"."spent_on");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_rates_positive" CHECK ("expenses"."from_per_eur" > 0 and "expenses"."to_per_eur" > 0);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_home_currency_unconverted" CHECK ("expenses"."original_currency" <> "expenses"."currency" or ("expenses"."original_amount_minor" = "expenses"."amount_minor" and "expenses"."from_per_eur" = 1 and "expenses"."to_per_eur" = 1));
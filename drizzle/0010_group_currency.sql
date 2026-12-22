-- Stop here, with nothing changed, if a row breaks the rule. The warning is there because drizzle-kit prints warnings
-- but exits without showing the error.
DO $$
DECLARE
  problem text;
BEGIN
  SELECT format('%s expenses or payments are not in the currency of their group, correct them first: %s',
    count(*), string_agg(kind || ' ' || id, ', ')) INTO problem
  FROM (
    SELECT 'expense' AS kind, e.id FROM public.expenses e JOIN public.groups g ON g.id = e.group_id
    WHERE e.currency <> g.currency
    UNION ALL
    SELECT 'payment', p.id FROM public.payments p JOIN public.groups g ON g.id = p.group_id
    WHERE p.currency <> g.currency
  ) AS mismatched
  HAVING count(*) > 0;
  IF problem IS NOT NULL THEN
    RAISE WARNING '%', problem;
    RAISE EXCEPTION '%', problem USING ERRCODE = 'foreign_key_violation';
  END IF;
END;
$$;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_id_currency_unique" UNIQUE("id","currency");--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_group_id_groups_id_fk";
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "payments_group_id_groups_id_fk";
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_group_currency_fk" FOREIGN KEY ("group_id","currency") REFERENCES "public"."groups"("id","currency") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_group_currency_fk" FOREIGN KEY ("group_id","currency") REFERENCES "public"."groups"("id","currency") ON DELETE cascade ON UPDATE no action;

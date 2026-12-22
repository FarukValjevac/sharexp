-- The shares of an expense add up to its amount_minor. Checked at commit, because an expense and its shares are
-- written in several statements.
CREATE FUNCTION "check_expense_share_sum"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  expected integer;
  actual bigint;
BEGIN
  -- Read again: the row may have changed or gone since the statement that queued this check.
  SELECT amount_minor INTO expected FROM public.expenses WHERE id = NEW.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(sum(amount_minor), 0) INTO actual FROM public.expense_shares WHERE expense_id = NEW.id;
  IF actual <> expected THEN
    RAISE EXCEPTION 'The shares of expense % add up to %, not to its amount %', NEW.id, actual, expected
      USING ERRCODE = 'check_violation', CONSTRAINT = 'expenses_share_sum';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "expenses_share_sum" AFTER INSERT OR UPDATE OF "id", "amount_minor" ON "expenses"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "check_expense_share_sum"();--> statement-breakpoint
-- A change to shares queues the check above once per statement and expense. A deferred trigger on expense_shares
-- itself would add up all shares once per share.
CREATE FUNCTION "queue_expense_share_sum"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.expenses SET amount_minor = amount_minor WHERE id IN (SELECT expense_id FROM changed_shares);
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "expense_shares_inserted" AFTER INSERT ON "expense_shares"
  REFERENCING NEW TABLE AS changed_shares FOR EACH STATEMENT EXECUTE FUNCTION "queue_expense_share_sum"();--> statement-breakpoint
CREATE TRIGGER "expense_shares_deleted" AFTER DELETE ON "expense_shares"
  REFERENCING OLD TABLE AS changed_shares FOR EACH STATEMENT EXECUTE FUNCTION "queue_expense_share_sum"();--> statement-breakpoint
-- An update can move a share to another expense: check the one it left and the one it went to.
CREATE TRIGGER "expense_shares_updated_from" AFTER UPDATE ON "expense_shares"
  REFERENCING OLD TABLE AS changed_shares FOR EACH STATEMENT EXECUTE FUNCTION "queue_expense_share_sum"();--> statement-breakpoint
CREATE TRIGGER "expense_shares_updated_to" AFTER UPDATE ON "expense_shares"
  REFERENCING NEW TABLE AS changed_shares FOR EACH STATEMENT EXECUTE FUNCTION "queue_expense_share_sum"();--> statement-breakpoint
-- Stop here, with nothing changed, if an expense from before breaks the rule (the warning: see 0010).
DO $$
DECLARE
  problem text;
BEGIN
  SELECT format('The shares of %s expenses do not add up to their amount, correct them first: %s',
    count(*), string_agg(id::text, ', ')) INTO problem
  FROM (
    SELECT e.id FROM public.expenses e LEFT JOIN public.expense_shares s ON s.expense_id = e.id
    GROUP BY e.id HAVING coalesce(sum(s.amount_minor), 0) <> e.amount_minor
  ) AS mismatched
  HAVING count(*) > 0;
  IF problem IS NOT NULL THEN
    RAISE WARNING '%', problem;
    RAISE EXCEPTION '%', problem USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

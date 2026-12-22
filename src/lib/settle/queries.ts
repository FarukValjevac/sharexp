import "server-only";

import { db, type DbExecutor } from "@/db/client";
import { groupBalances } from "@/lib/expenses/balance-queries";
import { type GroupAccess, withGroupLock } from "@/lib/groups/membership";
import { insertPayment } from "@/lib/payments/queries";
import {
  canMarkPaid,
  findSuggestion,
  type SettleNotice,
  STALE_NOTICE,
  type Suggestion,
  settleSuggestions,
  TOO_LARGE_NOTICE,
  type TransferChoice,
} from "./suggestions";

/**
 * The group's current "Settle up" suggestions, computed from the balances on every read (never
 * stored), so a suggestion shown earlier may be out of date by now. Runs on `executor` (default:
 * the pool).
 */
export async function groupSuggestions(
  access: GroupAccess,
  executor: DbExecutor = db,
): Promise<Suggestion[]> {
  return settleSuggestions(await groupBalances(access, { executor }));
}

type MarkResult = { recorded: true } | { recorded: false; notice: SettleNotice };

/**
 * Records `choice` as a payment dated `paidOn` if it is still exactly one of the group's
 * suggestions and small enough for one payment; otherwise records nothing and says why.
 *
 * The suggestions are computed again and the payment inserted under the group's lock, so two confirmations of the same suggestion at once record it only once: the
 * second waits, then sees the first payment in the balances and finds the suggestion gone.
 */
export async function recordSuggestedTransfer(
  access: GroupAccess,
  choice: TransferChoice | null,
  paidOn: string,
): Promise<MarkResult> {
  if (!choice) return { recorded: false, notice: STALE_NOTICE };
  return withGroupLock(access, async (tx, current): Promise<MarkResult> => {
    const suggestion = findSuggestion(await groupSuggestions(current, tx), choice);
    if (!suggestion) return { recorded: false, notice: STALE_NOTICE };
    if (!canMarkPaid(suggestion)) return { recorded: false, notice: TOO_LARGE_NOTICE };
    await insertPayment(tx, current, {
      fromUserId: suggestion.from.userId,
      toUserId: suggestion.to.userId,
      amountMinor: suggestion.amountMinor,
      paidOn,
      note: null,
    });
    return { recorded: true };
  });
}

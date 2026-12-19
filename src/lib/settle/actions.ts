"use server";

import { redirect } from "next/navigation";
import { todayIso } from "@/lib/expenses/expense-form";
import { requireMembership } from "@/lib/groups/membership";
import { recordSuggestedTransfer } from "./queries";
import { parseTransferChoice } from "./suggestions";

/**
 * "Mark as paid" on the confirm page: records the suggested transfer as a payment dated today.
 * The suggestions are computed again first (`recordSuggestedTransfer`); a transfer that is no
 * longer suggested exactly (other payer, receiver or amount), or too large for one payment,
 * records nothing and goes back to the group page with a notice.
 */
export async function markTransferPaid(form: FormData): Promise<void> {
  const access = await requireMembership(form.get("groupId"));
  const groupPath = `/groups/${access.group.id}`;
  const choice = parseTransferChoice({
    from: form.get("from"),
    to: form.get("to"),
    amount: form.get("amount"),
  });
  const result = await recordSuggestedTransfer(access, choice, todayIso());
  redirect(result.recorded ? groupPath : `${groupPath}?notice=${result.notice}`);
}

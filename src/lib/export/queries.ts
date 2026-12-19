import "server-only";

import { listExpenses, listParticipantEmails } from "@/lib/expenses/queries";
import type { GroupAccess } from "@/lib/groups/membership";
import { listPayments } from "@/lib/payments/queries";
import { toCsv } from "./csv";
import { groupCsvRows } from "./group-rows";

/** The group's expenses and payments as CSV text (see `groupCsvRows`). */
export async function groupCsv(access: GroupAccess): Promise<string> {
  const [expenses, participants, payments] = await Promise.all([
    listExpenses(access),
    listParticipantEmails(access),
    listPayments(access),
  ]);
  const rows = groupCsvRows(
    expenses.map((expense) => ({
      ...expense,
      participantEmails: participants.get(expense.id) ?? [],
    })),
    payments,
  );
  return toCsv(rows);
}

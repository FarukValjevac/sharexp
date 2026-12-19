import { minorDigits, minorToDecimal } from "@/lib/money";
import { displayUser, type UserEmail } from "@/lib/users/display";

/** How a deleted account appears in the file (the header is in English too). */
export const CSV_DELETED_MEMBER = "Deleted member";

const person = (email: UserEmail) => displayUser(email, CSV_DELETED_MEMBER);

/** An expense as the CSV export needs it; amounts in minor units. */
export type CsvExpense = {
  /** Calendar date as `YYYY-MM-DD`. */
  spentOn: string;
  description: string;
  payerEmail: UserEmail;
  /** Participants in the order the expense lists its shares. */
  participantEmails: readonly UserEmail[];
  /** In the group's home currency. */
  amountMinor: number;
  currency: string;
  /** The amount as entered and the date of the rate it was converted with. */
  original: { amountMinor: number; currency: string; rateDate: string };
  createdAt: Date;
};

/** A payment as the CSV export needs it; payments are always in the home currency. */
export type CsvPayment = {
  /** Calendar date as `YYYY-MM-DD`. */
  paidOn: string;
  note: string | null;
  fromEmail: UserEmail;
  toEmail: UserEmail;
  amountMinor: number;
  currency: string;
  createdAt: Date;
};

export const GROUP_CSV_HEADER = [
  "type",
  "date",
  "description",
  "paid by",
  "paid to",
  "participants",
  "original amount",
  "original currency",
  "amount",
  "home currency",
  "rate date",
] as const;

/** Minor units as a plain decimal with a dot and the currency's minor digits: `1234.50`, `1500` (JPY). */
const decimal = (amountMinor: number, currency: string) =>
  minorToDecimal(amountMinor, minorDigits(currency));

type Dated = { date: string; createdAt: Date; row: string[] };

/**
 * The rows of a group's CSV export: the header, then one row per expense and per payment, oldest
 * date first, then in the order they were recorded (an expense before a payment on a full tie).
 * Values are plain text; `toCsv` quotes and guards them.
 */
export function groupCsvRows(
  expenses: readonly CsvExpense[],
  payments: readonly CsvPayment[],
): string[][] {
  const dated: Dated[] = [
    ...expenses.map((expense) => ({
      date: expense.spentOn,
      createdAt: expense.createdAt,
      row: [
        "expense",
        expense.spentOn,
        expense.description,
        person(expense.payerEmail),
        "",
        expense.participantEmails.map(person).join("; "),
        decimal(expense.original.amountMinor, expense.original.currency),
        expense.original.currency,
        decimal(expense.amountMinor, expense.currency),
        expense.currency,
        expense.original.rateDate,
      ],
    })),
    ...payments.map((payment) => ({
      date: payment.paidOn,
      createdAt: payment.createdAt,
      row: [
        "payment",
        payment.paidOn,
        payment.note ?? "",
        person(payment.fromEmail),
        person(payment.toEmail),
        "",
        decimal(payment.amountMinor, payment.currency),
        payment.currency,
        decimal(payment.amountMinor, payment.currency),
        payment.currency,
        "",
      ],
    })),
  ];
  // Array sort is stable, so full ties keep expenses before payments.
  dated.sort(
    (a, b) =>
      (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
  return [[...GROUP_CSV_HEADER], ...dated.map(({ row }) => row)];
}

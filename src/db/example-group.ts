// The example group that `npm run db:seed` creates in a local development database.
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import type { db } from "@/db/client";
import {
  expenseActivity,
  expenses,
  expenseShares,
  groupInvites,
  groupMembers,
  groups,
  membershipActivity,
  paymentActivity,
  payments,
  users,
} from "@/db/schema";
import { expiresAt } from "@/lib/auth/tokens";
import { type ConvertedExpense, convertWithRates, sameCurrency } from "@/lib/expenses/conversion";
import { type SplitMode, splitExpense } from "@/lib/expenses/split";
import { generateInviteToken, INVITE_TTL_MS } from "@/lib/groups/invites";
import { lockGroup } from "@/lib/groups/lock";
import { joinedEntry } from "@/lib/groups/membership-activity";
import type { PaymentWrite } from "@/lib/payments/records";
import { parseEcbXml } from "@/lib/rates/ecb-feed";
import { perEur, rateOnOrBefore } from "@/lib/rates/lookup";

/** Fixed, so a later run finds the group whatever was renamed, edited or deleted in it. */
const EXAMPLE_GROUP_ID = "5b0c7a52-3f0e-4c1b-9d57-8a1f6e2d4c90";
const CURRENCY = "EUR";

/** In join order; the first one creates the group. */
export const EXAMPLE_EMAILS = ["anna@example.test", "ben@example.test", "cleo@example.test"];

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

/** Why the example group must not be written here, or null. `hosts`: where the driver connects to. */
export function seedRefusal(nodeEnv: string | undefined, hosts: readonly string[]): string | null {
  if (nodeEnv === "production") return "NODE_ENV is production";
  const remote = hosts.find((host) => !LOCAL_HOSTS.includes(host));
  return remote === undefined ? null : `the database host "${remote}" is not local`;
}

type Entered = {
  description: string;
  amountMinor: number;
  currency?: string;
  spentOn: string;
  paidBy: string;
  splitMode: SplitMode;
  /** Participants in join order, each with the value entered for the split mode. */
  split: [userId: string, value?: number][];
};

/** The expenses as the app would store them. Dates lie within the recorded exchange rates. */
export function exampleExpenses(anna: string, ben: string, cleo: string): ConvertedExpense[] {
  const entered: Entered[] = [
    {
      description: "Holiday flat",
      amountMinor: 42000,
      spentOn: "2026-12-07",
      paidBy: anna,
      splitMode: "even",
      split: [[anna], [ben], [cleo]],
    },
    {
      description: "Groceries",
      amountMinor: 6430,
      spentOn: "2026-12-08",
      paidBy: ben,
      splitMode: "even",
      split: [[anna], [ben], [cleo]],
    },
    {
      description: "Rental car",
      amountMinor: 15000,
      spentOn: "2026-12-09",
      paidBy: cleo,
      splitMode: "shares",
      split: [
        [anna, 2],
        [ben, 1],
        [cleo, 1],
      ],
    },
    {
      description: "Dinner by the harbour",
      amountMinor: 8750,
      spentOn: "2026-12-10",
      paidBy: ben,
      splitMode: "exact",
      split: [
        [anna, 3200],
        [ben, 3050],
        [cleo, 2500],
      ],
    },
    {
      description: "Concert tickets",
      amountMinor: 9600,
      spentOn: "2026-12-11",
      paidBy: anna,
      splitMode: "percent",
      split: [
        [anna, 5000],
        [cleo, 5000],
      ],
    },
    {
      // A Saturday: converted with the rate of the Friday before.
      description: "Boat tour",
      amountMinor: 10000,
      currency: "USD",
      spentOn: "2026-12-12",
      paidBy: cleo,
      splitMode: "even",
      split: [[anna], [ben], [cleo]],
    },
  ];
  const days = parseEcbXml(
    readFileSync(
      new URL("../lib/rates/fixtures/eurofxref-hist-sample.xml", import.meta.url),
      "utf8",
    ),
  );

  return entered.map(({ split, currency = CURRENCY, ...expense }) => {
    const result = splitExpense({
      amountMinor: expense.amountMinor,
      mode: expense.splitMode,
      participants: split.map(([userId, value]) => ({ userId, value })),
    });
    if (!result.ok) throw new Error(`${expense.description}: ${result.error.code}`);
    const shares = result.shares.map((share) => ({
      ...share,
      inputValue: split.find(([userId]) => userId === share.userId)?.[1] ?? null,
    }));
    const entry = { ...expense, currency, shares };
    if (currency === CURRENCY) return sameCurrency(entry);

    const day = rateOnOrBefore(days, expense.spentOn);
    const fromPerEur = day && perEur(day, currency);
    if (!fromPerEur) throw new Error(`${expense.description}: no exchange rate`);
    const rates = { rateDate: day.date, fromPerEur, toPerEur: "1" };
    const converted = convertWithRates(entry, CURRENCY, rates);
    if (!converted.ok) throw new Error(`${expense.description}: ${converted.error}`);
    return converted.data;
  });
}

export function examplePayment(anna: string, ben: string): PaymentWrite {
  return {
    fromUserId: ben,
    toUserId: anna,
    amountMinor: 5000,
    paidOn: "2026-12-14",
    note: "First part for the flat",
  };
}

const at = (day: string, time = "18:00") => new Date(`${day}T${time}:00Z`);

/**
 * Creates the example group in one transaction. Returns false and writes nothing when it was created
 * before. Only inserts: people who already have an account keep it as it is.
 */
export async function seedExampleGroup(database: typeof db): Promise<boolean> {
  return database.transaction(async (tx) => {
    const groupId = EXAMPLE_GROUP_ID;
    // A second run at the same time waits here, then finds the group.
    await lockGroup(tx, groupId);
    if ((await tx.$count(groups, eq(groups.id, groupId))) > 0) return false;

    await tx
      .insert(users)
      .values(EXAMPLE_EMAILS.map((email) => ({ email })))
      .onConflictDoNothing();
    const accounts = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(users.email, EXAMPLE_EMAILS))
      // Like `lockAccount`: none of them can be deleted meanwhile.
      .for("share");
    const [anna, ben, cleo] = EXAMPLE_EMAILS.map(
      (email) => accounts.find((account) => account.email === email)?.id,
    );
    if (!anna || !ben || !cleo) throw new Error("An example account was deleted meanwhile");

    // Times are set by hand: within one transaction `now()` would give every entry the same one.
    const created = at("2026-12-06");
    await tx.insert(groups).values({
      id: groupId,
      name: "Weekend in Lisbon",
      currency: CURRENCY,
      createdBy: anna,
      createdAt: created,
    });
    await tx.insert(groupInvites).values({
      groupId,
      token: generateInviteToken(),
      expiresAt: expiresAt(new Date(), INVITE_TTL_MS),
    });
    const joined = [
      { userId: anna, joinedAt: created },
      { userId: ben, joinedAt: at("2026-12-06", "18:10") },
      { userId: cleo, joinedAt: at("2026-12-06", "18:20") },
    ];
    await tx.insert(groupMembers).values(joined.map((member) => ({ groupId, ...member })));
    await tx.insert(membershipActivity).values(
      joined.map(({ userId, joinedAt }) => ({
        groupId,
        ...joinedEntry(userId),
        createdAt: joinedAt,
      })),
    );

    for (const { original, shares, ...expense } of exampleExpenses(anna, ben, cleo)) {
      const createdAt = at(expense.spentOn);
      const [row] = await tx
        .insert(expenses)
        .values({
          ...expense,
          groupId,
          originalAmountMinor: original.amountMinor,
          originalCurrency: original.currency,
          rateDate: original.rateDate,
          fromPerEur: original.fromPerEur,
          toPerEur: original.toPerEur,
          createdBy: expense.paidBy,
          createdAt,
          updatedAt: createdAt,
        })
        .returning({ id: expenses.id });
      const expenseId = row!.id;
      await tx.insert(expenseShares).values(shares.map((share) => ({ expenseId, ...share })));
      await tx.insert(expenseActivity).values({
        groupId,
        actorId: expense.paidBy,
        kind: "added",
        expenseId,
        description: expense.description,
        amountMinor: expense.amountMinor,
        currency: CURRENCY,
        createdAt,
      });
    }

    const { note, paidOn, ...transfer } = examplePayment(anna, ben);
    const createdAt = at(paidOn);
    const [payment] = await tx
      .insert(payments)
      .values({
        ...transfer,
        groupId,
        currency: CURRENCY,
        paidOn,
        note,
        createdBy: ben,
        createdAt,
        updatedAt: createdAt,
      })
      .returning({ id: payments.id });
    await tx.insert(paymentActivity).values({
      ...transfer,
      groupId,
      actorId: ben,
      kind: "added",
      paymentId: payment!.id,
      currency: CURRENCY,
      createdAt,
    });
    return true;
  });
}

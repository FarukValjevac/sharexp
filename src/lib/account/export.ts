// "Export my data": the JSON a signed-in user downloads from /account. Pure, so the shape is unit-tested;
// the format is documented in docs/data-export.md (bump `EXPORT_FORMAT_VERSION` on a breaking change).
import type { ExpenseActivityKind, MembershipActivityKind } from "@/db/schema";
import type { SplitMode } from "@/lib/expenses/split";

export const EXPORT_FORMAT_VERSION = 1;

/** Another person (or the user) in the export: a user id only, never an email. */
export type PersonRef = { userId: string; deletedMember: boolean };

export type MembershipStatus = "member" | "left" | "removed" | "former";

export type ExportInput = {
  exportedAt: Date;
  account: { id: string; email: string; createdAt: Date };
  /** Accounts that were deleted; they are flagged as "Deleted member". */
  deletedUserIds?: ReadonlySet<string>;
  /** Every group the user is or was part of, or that a row below refers to. */
  groups: readonly {
    id: string;
    name: string;
    currency: string;
    createdBy: string;
    createdAt: Date;
  }[];
  /** The user's current membership rows. */
  memberships: readonly { groupId: string; joinedAt: Date }[];
  /** Membership activity where the user is the actor or the subject. */
  membershipActivity: readonly {
    id: string;
    groupId: string;
    kind: MembershipActivityKind;
    actorId: string;
    subjectId: string | null;
    createdAt: Date;
  }[];
  /** Expenses the user paid or has a share in; `myShareMinor` is null without a share. */
  expenses: readonly {
    id: string;
    groupId: string;
    description: string;
    spentOn: string;
    amountMinor: number;
    currency: string;
    originalAmountMinor: number;
    originalCurrency: string;
    rateDate: string;
    fromPerEur: string;
    toPerEur: string;
    splitMode: SplitMode;
    paidBy: string;
    myShareMinor: number | null;
    createdAt: Date;
    updatedAt: Date;
  }[];
  /** Payments the user made or received. */
  payments: readonly {
    id: string;
    groupId: string;
    fromUserId: string;
    toUserId: string;
    amountMinor: number;
    currency: string;
    paidOn: string;
    note: string | null;
    createdAt: Date;
    updatedAt: Date;
  }[];
  /** Expense activity the user caused. */
  expenseActivity: readonly {
    id: string;
    groupId: string;
    kind: ExpenseActivityKind;
    expenseId: string | null;
    description: string;
    amountMinor: number;
    currency: string;
    createdAt: Date;
  }[];
  /** Payment activity the user caused. */
  paymentActivity: readonly {
    id: string;
    groupId: string;
    kind: ExpenseActivityKind;
    paymentId: string | null;
    fromUserId: string;
    toUserId: string;
    amountMinor: number;
    currency: string;
    createdAt: Date;
  }[];
};

export type DataExport = ReturnType<typeof buildDataExport>;

/** By time, then id, so the file is the same for the same data. */
const byTimeThenId = <T extends { createdAt: Date; id: string }>(a: T, b: T) =>
  a.createdAt.getTime() - b.createdAt.getTime() || compare(a.id, b.id);

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The export as plain JSON-ready data: dates as ISO strings, amounts in minor units. */
export function buildDataExport(input: ExportInput) {
  const me = input.account.id;
  const deleted = input.deletedUserIds ?? new Set<string>();
  const person = (userId: string): PersonRef => ({ userId, deletedMember: deleted.has(userId) });
  const current = new Map(input.memberships.map((m) => [m.groupId, m.joinedAt]));

  // How each former membership ended: the user's last join, leave or removal in that group.
  const lastEvent = new Map<string, ExportInput["membershipActivity"][number]>();
  for (const event of [...input.membershipActivity].sort(byTimeThenId)) {
    const mine =
      (event.kind === "joined" && event.actorId === me) ||
      (event.kind === "left" && event.actorId === me) ||
      (event.kind === "removed" && event.subjectId === me);
    if (mine) lastEvent.set(event.groupId, event);
  }

  const groups = [...input.groups]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || compare(a.id, b.id))
    .map((group) => {
      const joinedAt = current.get(group.id);
      const last = lastEvent.get(group.id);
      const status: MembershipStatus =
        joinedAt !== undefined
          ? "member"
          : last?.kind === "left"
            ? "left"
            : last?.kind === "removed"
              ? "removed"
              : "former";
      return {
        id: group.id,
        name: group.name,
        currency: group.currency,
        createdAt: group.createdAt.toISOString(),
        createdBy: person(group.createdBy),
        membership: {
          status,
          joinedAt: joinedAt?.toISOString() ?? null,
          endedAt: status === "left" || status === "removed" ? last!.createdAt.toISOString() : null,
        },
      };
    });

  const expenses = [...input.expenses]
    .sort((a, b) => compare(a.spentOn, b.spentOn) || byTimeThenId(a, b))
    .map((e) => ({
      id: e.id,
      groupId: e.groupId,
      description: e.description,
      date: e.spentOn,
      amountMinor: e.amountMinor,
      currency: e.currency,
      originalAmountMinor: e.originalAmountMinor,
      originalCurrency: e.originalCurrency,
      rateDate: e.rateDate,
      fromPerEur: e.fromPerEur,
      toPerEur: e.toPerEur,
      splitMode: e.splitMode,
      paidBy: person(e.paidBy),
      paidByMe: e.paidBy === me,
      myShareMinor: e.myShareMinor,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    }));

  const payments = [...input.payments]
    .sort((a, b) => compare(a.paidOn, b.paidOn) || byTimeThenId(a, b))
    .map((p) => ({
      id: p.id,
      groupId: p.groupId,
      date: p.paidOn,
      from: person(p.fromUserId),
      to: person(p.toUserId),
      direction: p.fromUserId === me ? ("sent" as const) : ("received" as const),
      amountMinor: p.amountMinor,
      currency: p.currency,
      note: p.note,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

  const activity = [
    ...input.expenseActivity.map((a) => ({
      sortKey: a,
      entry: {
        type: "expense" as const,
        id: a.id,
        groupId: a.groupId,
        kind: a.kind,
        createdAt: a.createdAt.toISOString(),
        expenseId: a.expenseId,
        description: a.description,
        amountMinor: a.amountMinor,
        currency: a.currency,
      },
    })),
    ...input.paymentActivity.map((a) => ({
      sortKey: a,
      entry: {
        type: "payment" as const,
        id: a.id,
        groupId: a.groupId,
        kind: a.kind,
        createdAt: a.createdAt.toISOString(),
        paymentId: a.paymentId,
        from: person(a.fromUserId),
        to: person(a.toUserId),
        amountMinor: a.amountMinor,
        currency: a.currency,
      },
    })),
    ...input.membershipActivity
      .filter((a) => a.actorId === me)
      .map((a) => ({
        sortKey: a,
        entry: {
          type: "membership" as const,
          id: a.id,
          groupId: a.groupId,
          kind: a.kind,
          createdAt: a.createdAt.toISOString(),
          subject: a.subjectId === null ? null : person(a.subjectId),
        },
      })),
  ]
    .sort((a, b) => byTimeThenId(a.sortKey, b.sortKey))
    .map((a) => a.entry);

  return {
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: input.exportedAt.toISOString(),
    account: {
      id: me,
      email: input.account.email,
      createdAt: input.account.createdAt.toISOString(),
    },
    groups,
    expenses,
    payments,
    activity,
  };
}

/** `Content-Disposition` for the download, named after the export day (UTC). */
export function exportAttachment(exportedAt: Date): string {
  return `attachment; filename="sharexp-data-${exportedAt.toISOString().slice(0, 10)}.json"`;
}

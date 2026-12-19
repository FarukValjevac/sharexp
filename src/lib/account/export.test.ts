import { describe, expect, it } from "vitest";
import { buildDataExport, exportAttachment, type ExportInput } from "./export";

const ME = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const GONE = "00000000-0000-4000-8000-000000000003";
const G_CURRENT = "10000000-0000-4000-8000-000000000001";
const G_LEFT = "10000000-0000-4000-8000-000000000002";
const G_REMOVED = "10000000-0000-4000-8000-000000000003";
const G_OLD = "10000000-0000-4000-8000-000000000004";

const at = (iso: string) => new Date(iso);

function input(overrides: Partial<ExportInput> = {}): ExportInput {
  return {
    exportedAt: at("2026-12-19T10:00:00Z"),
    account: { id: ME, email: "me@example.test", createdAt: at("2026-11-01T08:00:00Z") },
    groups: [],
    memberships: [],
    membershipActivity: [],
    expenses: [],
    payments: [],
    expenseActivity: [],
    paymentActivity: [],
    ...overrides,
  };
}

const group = (id: string, createdBy: string, createdAt: string) => ({
  id,
  name: `Group ${id.slice(-1)}`,
  currency: "EUR",
  createdBy,
  createdAt: at(createdAt),
});

describe("buildDataExport", () => {
  it("starts with the format version, the export time and the account", () => {
    const data = buildDataExport(input());
    expect(data).toEqual({
      formatVersion: 1,
      exportedAt: "2026-12-19T10:00:00.000Z",
      account: { id: ME, email: "me@example.test", createdAt: "2026-11-01T08:00:00.000Z" },
      groups: [],
      expenses: [],
      payments: [],
      activity: [],
    });
  });

  it("gives every group the user's membership status: member, left, removed or former", () => {
    const data = buildDataExport(
      input({
        groups: [
          group(G_OLD, OTHER, "2026-11-04T00:00:00Z"),
          group(G_REMOVED, OTHER, "2026-11-03T00:00:00Z"),
          group(G_LEFT, OTHER, "2026-11-02T00:00:00Z"),
          group(G_CURRENT, ME, "2026-11-01T00:00:00Z"),
        ],
        memberships: [{ groupId: G_CURRENT, joinedAt: at("2026-11-01T00:00:00Z") }],
        membershipActivity: [
          {
            id: "a1",
            groupId: G_LEFT,
            kind: "joined",
            actorId: ME,
            subjectId: null,
            createdAt: at("2026-11-02T01:00:00Z"),
          },
          {
            id: "a2",
            groupId: G_LEFT,
            kind: "left",
            actorId: ME,
            subjectId: null,
            createdAt: at("2026-11-05T00:00:00Z"),
          },
          {
            id: "a3",
            groupId: G_REMOVED,
            kind: "removed",
            actorId: OTHER,
            subjectId: ME,
            createdAt: at("2026-11-06T00:00:00Z"),
          },
        ],
      }),
    );
    expect(data.groups.map((g) => [g.id, g.membership])).toEqual([
      [G_CURRENT, { status: "member", joinedAt: "2026-11-01T00:00:00.000Z", endedAt: null }],
      [G_LEFT, { status: "left", joinedAt: null, endedAt: "2026-11-05T00:00:00.000Z" }],
      [G_REMOVED, { status: "removed", joinedAt: null, endedAt: "2026-11-06T00:00:00.000Z" }],
      // No recorded leave or removal (it happened before membership history was kept).
      [G_OLD, { status: "former", joinedAt: null, endedAt: null }],
    ]);
    expect(data.groups[0]?.createdBy).toEqual({ userId: ME, deletedMember: false });
  });

  it("reads a rejoin after a removal as a current membership", () => {
    const data = buildDataExport(
      input({
        groups: [group(G_REMOVED, OTHER, "2026-11-03T00:00:00Z")],
        memberships: [{ groupId: G_REMOVED, joinedAt: at("2026-11-07T00:00:00Z") }],
        membershipActivity: [
          {
            id: "a3",
            groupId: G_REMOVED,
            kind: "removed",
            actorId: OTHER,
            subjectId: ME,
            createdAt: at("2026-11-06T00:00:00Z"),
          },
        ],
      }),
    );
    expect(data.groups[0]?.membership.status).toBe("member");
  });

  it("keeps the user's share and the conversion of each expense, people by id only", () => {
    const data = buildDataExport(
      input({
        deletedUserIds: new Set([GONE]),
        expenses: [
          {
            id: "e2",
            groupId: G_CURRENT,
            description: "Dinner",
            spentOn: "2026-12-05",
            amountMinor: 9342,
            currency: "EUR",
            originalAmountMinor: 10000,
            originalCurrency: "USD",
            rateDate: "2026-12-04",
            fromPerEur: "1.0704",
            toPerEur: "1",
            splitMode: "even",
            paidBy: GONE,
            myShareMinor: 4671,
            createdAt: at("2026-12-05T20:00:00Z"),
            updatedAt: at("2026-12-05T20:00:00Z"),
          },
          {
            id: "e1",
            groupId: G_CURRENT,
            description: "Taxi",
            spentOn: "2026-12-01",
            amountMinor: 3000,
            currency: "EUR",
            originalAmountMinor: 3000,
            originalCurrency: "EUR",
            rateDate: "2026-12-01",
            fromPerEur: "1",
            toPerEur: "1",
            splitMode: "exact",
            paidBy: ME,
            myShareMinor: null,
            createdAt: at("2026-12-01T09:00:00Z"),
            updatedAt: at("2026-12-02T09:00:00Z"),
          },
        ],
      }),
    );
    expect(data.expenses.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(data.expenses[1]).toEqual({
      id: "e2",
      groupId: G_CURRENT,
      description: "Dinner",
      date: "2026-12-05",
      amountMinor: 9342,
      currency: "EUR",
      originalAmountMinor: 10000,
      originalCurrency: "USD",
      rateDate: "2026-12-04",
      fromPerEur: "1.0704",
      toPerEur: "1",
      splitMode: "even",
      paidBy: { userId: GONE, deletedMember: true },
      paidByMe: false,
      myShareMinor: 4671,
      createdAt: "2026-12-05T20:00:00.000Z",
      updatedAt: "2026-12-05T20:00:00.000Z",
    });
    expect(data.expenses[0]).toMatchObject({ paidByMe: true, myShareMinor: null });
  });

  it("marks payments as sent or received", () => {
    const payment = {
      groupId: G_CURRENT,
      amountMinor: 1725,
      currency: "EUR",
      paidOn: "2026-12-05",
      note: null,
      createdAt: at("2026-12-05T10:00:00Z"),
      updatedAt: at("2026-12-05T10:00:00Z"),
    };
    const data = buildDataExport(
      input({
        payments: [
          { ...payment, id: "p2", fromUserId: OTHER, toUserId: ME, note: "cash" },
          { ...payment, id: "p1", fromUserId: ME, toUserId: OTHER },
        ],
      }),
    );
    expect(data.payments.map((p) => [p.id, p.direction, p.from.userId, p.to.userId])).toEqual([
      ["p1", "sent", ME, OTHER],
      ["p2", "received", OTHER, ME],
    ]);
    expect(data.payments[1]?.note).toBe("cash");
  });

  it("merges the activity the user caused, oldest first, and leaves out what others did to them", () => {
    const data = buildDataExport(
      input({
        expenseActivity: [
          {
            id: "x1",
            groupId: G_CURRENT,
            kind: "added",
            expenseId: "e1",
            description: "Taxi",
            amountMinor: 3000,
            currency: "EUR",
            createdAt: at("2026-12-01T09:00:00Z"),
          },
        ],
        paymentActivity: [
          {
            id: "y1",
            groupId: G_CURRENT,
            kind: "deleted",
            paymentId: null,
            fromUserId: ME,
            toUserId: OTHER,
            amountMinor: 500,
            currency: "EUR",
            createdAt: at("2026-12-03T09:00:00Z"),
          },
        ],
        membershipActivity: [
          {
            id: "m2",
            groupId: G_CURRENT,
            kind: "removed",
            actorId: ME,
            subjectId: OTHER,
            createdAt: at("2026-12-02T09:00:00Z"),
          },
          {
            id: "m1",
            groupId: G_CURRENT,
            kind: "joined",
            actorId: ME,
            subjectId: null,
            createdAt: at("2026-11-30T09:00:00Z"),
          },
          {
            id: "m3",
            groupId: G_REMOVED,
            kind: "removed",
            actorId: OTHER,
            subjectId: ME,
            createdAt: at("2026-12-04T09:00:00Z"),
          },
        ],
      }),
    );
    expect(data.activity.map((a) => [a.type, a.kind, a.id])).toEqual([
      ["membership", "joined", "m1"],
      ["expense", "added", "x1"],
      ["membership", "removed", "m2"],
      ["payment", "deleted", "y1"],
    ]);
    expect(data.activity[2]).toEqual({
      type: "membership",
      id: "m2",
      groupId: G_CURRENT,
      kind: "removed",
      createdAt: "2026-12-02T09:00:00.000Z",
      subject: { userId: OTHER, deletedMember: false },
    });
  });

  it("never contains an email other than the account's", () => {
    const text = JSON.stringify(
      buildDataExport(
        input({
          groups: [group(G_CURRENT, OTHER, "2026-11-01T00:00:00Z")],
          payments: [
            {
              id: "p1",
              groupId: G_CURRENT,
              fromUserId: OTHER,
              toUserId: ME,
              amountMinor: 1,
              currency: "EUR",
              paidOn: "2026-12-01",
              note: null,
              createdAt: at("2026-12-01T00:00:00Z"),
              updatedAt: at("2026-12-01T00:00:00Z"),
            },
          ],
        }),
      ),
    );
    expect(text.match(/[^"\s]+@[^"\s]+/g)).toEqual(["me@example.test"]);
  });
});

describe("exportAttachment", () => {
  it("names the file after the export day", () => {
    expect(exportAttachment(at("2026-12-19T23:30:00Z"))).toBe(
      'attachment; filename="sharexp-data-2026-12-19.json"',
    );
  });
});

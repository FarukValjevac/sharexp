import { describe, expect, it } from "vitest";
import { parseExpenseForm, storedFormValues, todayIso, valueField } from "./expense-form";

// Join order A, B, C differs from id order (C < A < B) on purpose.
const A = "a0000000-0000-4000-8000-000000000000";
const B = "b0000000-0000-4000-8000-000000000000";
const C = "00000000-0000-4000-8000-00000000000c";
const OUTSIDER = "f0000000-0000-4000-8000-000000000000";
const context = { currency: "EUR", currencies: ["EUR"], memberIds: [A, B, C] };
const foreign = { ...context, currencies: ["EUR", "USD", "JPY"] };

type Fields = {
  description?: string;
  amount?: string;
  currency?: string;
  spentOn?: string;
  paidBy?: string;
  mode?: string;
  participants?: string[];
  values?: Record<string, string>;
};

function form(fields: Fields = {}): FormData {
  const data = new FormData();
  data.set("description", fields.description ?? "Dinner");
  data.set("amount", fields.amount ?? "100.00");
  if (fields.currency !== undefined) data.set("currency", fields.currency);
  data.set("spentOn", fields.spentOn ?? "2026-12-19");
  data.set("paidBy", fields.paidBy ?? A);
  data.set("mode", fields.mode ?? "even");
  for (const id of fields.participants ?? [A, B, C]) data.append("participants", id);
  for (const [name, value] of Object.entries(fields.values ?? {})) data.set(name, value);
  return data;
}

const errorsOf = (fields: Fields, ctx = context) => {
  const result = parseExpenseForm(form(fields), ctx);
  if (result.ok) throw new Error("expected errors");
  return result.errors;
};

describe("parseExpenseForm", () => {
  it("splits an even expense in join order and stores no input values", () => {
    const result = parseExpenseForm(form({ participants: [C, B, A] }), context);
    expect(result).toEqual({
      ok: true,
      data: {
        description: "Dinner",
        amountMinor: 10000,
        currency: "EUR",
        spentOn: "2026-12-19",
        paidBy: A,
        splitMode: "even",
        shares: [
          { userId: A, amountMinor: 3334, inputValue: null },
          { userId: B, amountMinor: 3333, inputValue: null },
          { userId: C, amountMinor: 3333, inputValue: null },
        ],
      },
      // What was typed, for the form if the conversion refuses the entry afterwards.
      values: expect.objectContaining({ amount: "100.00", participants: [C, B, A] }),
    });
  });

  it("splits by shares and keeps the shares entered", () => {
    const result = parseExpenseForm(
      form({
        amount: "10,00",
        mode: "shares",
        values: {
          [valueField("shares", A)]: "2",
          [valueField("shares", B)]: " 1 ",
          [valueField("shares", C)]: "1",
        },
      }),
      context,
    );
    expect(result.ok && result.data.shares).toEqual([
      { userId: A, amountMinor: 500, inputValue: 2 },
      { userId: B, amountMinor: 250, inputValue: 1 },
      { userId: C, amountMinor: 250, inputValue: 1 },
    ]);
  });

  it("splits by percent into basis points", () => {
    const result = parseExpenseForm(
      form({
        mode: "percent",
        participants: [A, B],
        values: { [valueField("percent", A)]: "33,33", [valueField("percent", B)]: "66.67" },
      }),
      context,
    );
    expect(result.ok && result.data.shares).toEqual([
      { userId: A, amountMinor: 3333, inputValue: 3333 },
      { userId: B, amountMinor: 6667, inputValue: 6667 },
    ]);
  });

  it("takes exact amounts, including 0 for someone who shares nothing", () => {
    const result = parseExpenseForm(
      form({
        amount: "30",
        mode: "exact",
        values: {
          [valueField("exact", A)]: "30",
          [valueField("exact", B)]: "0",
          [valueField("exact", C)]: "0,00",
        },
      }),
      context,
    );
    expect(result.ok && result.data.shares).toEqual([
      { userId: A, amountMinor: 3000, inputValue: 3000 },
      { userId: B, amountMinor: 0, inputValue: 0 },
      { userId: C, amountMinor: 0, inputValue: 0 },
    ]);
  });

  it("lets a payer who does not share pay", () => {
    const result = parseExpenseForm(form({ paidBy: C, participants: [A, B] }), context);
    expect(result.ok && result.data.paidBy).toBe(C);
  });

  it("ignores values of other modes", () => {
    const result = parseExpenseForm(form({ values: { [valueField("shares", A)]: "x" } }), context);
    expect(result.ok).toBe(true);
  });

  it.each([
    ["", "required"],
    ["   ", "required"],
    ["x".repeat(101), "tooLong"],
    ["a\nb", "controlCharacters"],
  ])("refuses the description %j as %s", (description, code) => {
    expect(errorsOf({ description }).description).toBe(code);
  });

  it("accepts a description of 100 characters, trimmed", () => {
    const result = parseExpenseForm(form({ description: ` ${"é".repeat(100)} ` }), context);
    expect(result.ok && result.data.description).toBe("é".repeat(100));
  });

  it.each([
    ["", "invalid"],
    ["abc", "invalid"],
    ["1.234", "too_many_decimals"],
    ["-5", "not_positive"],
    ["0", "not_positive"],
    ["10000000.01", "too_large"],
  ])("refuses the amount %j as %s", (amount, code) => {
    expect(errorsOf({ amount }).amount).toBe(code);
  });

  it("takes the home currency when no currency is posted", () => {
    const result = parseExpenseForm(form(), foreign);
    expect(result.ok && result.data.currency).toBe("EUR");
  });

  it("reads the amount and exact parts in the chosen currency", () => {
    const result = parseExpenseForm(
      form({
        amount: "1500",
        currency: "JPY",
        mode: "exact",
        participants: [A, B],
        values: { [valueField("exact", A)]: "1000", [valueField("exact", B)]: "500" },
      }),
      foreign,
    );
    expect(result.ok && result.data).toMatchObject({
      amountMinor: 1500,
      currency: "JPY",
      shares: [
        { userId: A, amountMinor: 1000, inputValue: 1000 },
        { userId: B, amountMinor: 500, inputValue: 500 },
      ],
    });
  });

  it("splits in the chosen currency", () => {
    const result = parseExpenseForm(form({ amount: "100", currency: "USD" }), foreign);
    expect(result.ok && result.data).toMatchObject({
      amountMinor: 10000,
      currency: "USD",
      shares: [{ amountMinor: 3334 }, { amountMinor: 3333 }, { amountMinor: 3333 }],
    });
  });

  it("checks decimals against the chosen currency", () => {
    expect(errorsOf({ amount: "10.50", currency: "JPY" }, foreign).amount).toBe(
      "too_many_decimals",
    );
    const values = { [valueField("exact", A)]: "10.5", [valueField("exact", B)]: "0" };
    expect(
      errorsOf(
        { amount: "10", currency: "JPY", mode: "exact", participants: [A, B], values },
        foreign,
      ).values,
    ).toEqual([A]);
  });

  it.each(["GBP", "usd", " USD", "XXX", "EURO"])(
    "refuses the currency %j when it is not offered",
    (currency) => {
      expect(errorsOf({ currency }, foreign).currency).toBe("invalid");
    },
  );

  it("offers only the home currency when the context says so", () => {
    expect(errorsOf({ currency: "USD" }).currency).toBe("invalid");
    expect(parseExpenseForm(form({ currency: "EUR" }), context).ok).toBe(true);
  });

  it.each(["", "2026-02-30", "1999-12-31", "2100-01-01", "19.12.2026"])(
    "refuses the date %j",
    (spentOn) => {
      expect(errorsOf({ spentOn }).spentOn).toBe("invalid");
    },
  );

  it("refuses a payer who is not a member", () => {
    expect(errorsOf({ paidBy: OUTSIDER }).paidBy).toBe("invalid");
  });

  it("accepts people already on an edited expense", () => {
    const result = parseExpenseForm(form({ paidBy: OUTSIDER, participants: [OUTSIDER, A] }), {
      ...context,
      formerIds: [OUTSIDER],
    });
    // Former members come after current ones.
    expect(result.ok && result.data.shares.map((s) => s.userId)).toEqual([A, OUTSIDER]);
  });

  it("refuses an unknown split mode", () => {
    expect(errorsOf({ mode: "random" }).mode).toBe("invalid");
  });

  it("refuses no participants, an outsider and a participant twice", () => {
    expect(errorsOf({ participants: [] }).participants).toBe("none");
    expect(errorsOf({ participants: [A, OUTSIDER] }).participants).toBe("invalid");
    expect(errorsOf({ participants: [A, A] }).participants).toBe("invalid");
  });

  it("names each participant whose value does not fit the mode", () => {
    const shares = {
      [valueField("shares", A)]: "1.5",
      [valueField("shares", B)]: "2",
      [valueField("shares", C)]: "",
    };
    expect(errorsOf({ mode: "shares", values: shares }).values).toEqual([A, C]);
    const zero = {
      [valueField("shares", A)]: "0",
      [valueField("shares", B)]: "1",
      [valueField("shares", C)]: "1",
    };
    expect(errorsOf({ mode: "shares", values: zero }).values).toEqual([A]);
    const percent = {
      [valueField("percent", A)]: "100.001",
      [valueField("percent", B)]: "-1",
      [valueField("percent", C)]: "0",
    };
    expect(errorsOf({ mode: "percent", values: percent }).values).toEqual([A, B, C]);
    const exact = {
      [valueField("exact", A)]: "1.001",
      [valueField("exact", B)]: "-1",
      [valueField("exact", C)]: "",
    };
    expect(errorsOf({ mode: "exact", values: exact }).values).toEqual([A, B, C]);
  });

  it.each([".", ",", " . ", "0.000", "0,000", "-0", "00.0.0"])(
    "refuses the exact amount %j like any malformed amount",
    (input) => {
      const values = {
        [valueField("exact", A)]: "30",
        [valueField("exact", B)]: input,
      };
      expect(
        errorsOf({ amount: "30", mode: "exact", participants: [A, B], values }).values,
      ).toEqual([B]);
    },
  );

  it("takes 0 for an exact amount written with the currency's decimals or fewer", () => {
    for (const zero of ["0", "00", "0.0", "0,00", ".00", "0."]) {
      const result = parseExpenseForm(
        form({
          amount: "30",
          mode: "exact",
          participants: [A, B],
          values: { [valueField("exact", A)]: "30", [valueField("exact", B)]: zero },
        }),
        context,
      );
      expect(result.ok && result.data.shares[1]).toEqual({
        userId: B,
        amountMinor: 0,
        inputValue: 0,
      });
    }
  });

  it("refuses exact amounts that do not add up and says by how much", () => {
    const values = {
      [valueField("exact", A)]: "50",
      [valueField("exact", B)]: "30",
      [valueField("exact", C)]: "10",
    };
    expect(errorsOf({ mode: "exact", values }).split).toEqual({
      code: "exact_sum",
      differenceMinor: 1000,
    });
  });

  it("refuses percentages that do not add up to 100", () => {
    const values = {
      [valueField("percent", A)]: "50",
      [valueField("percent", B)]: "30",
      [valueField("percent", C)]: "10",
    };
    expect(errorsOf({ mode: "percent", values }).split).toEqual({
      code: "percent_sum",
      totalBasisPoints: 9000,
    });
  });

  it("gives back what was typed after an error", () => {
    const result = parseExpenseForm(
      form({
        amount: "abc",
        currency: "USD",
        mode: "exact",
        participants: [B],
        values: { [valueField("exact", B)]: "5" },
      }),
      foreign,
    );
    expect(result).toMatchObject({
      ok: false,
      values: {
        description: "Dinner",
        amount: "abc",
        currency: "USD",
        spentOn: "2026-12-19",
        paidBy: A,
        mode: "exact",
        participants: [B],
        values: { [valueField("exact", B)]: "5" },
      },
    });
  });

  it("treats missing and non-text fields as empty", () => {
    const data = new FormData();
    data.set("description", new Blob(["x"]));
    const result = parseExpenseForm(data, context);
    expect(result).toMatchObject({
      ok: false,
      errors: {
        description: "required",
        amount: "invalid",
        spentOn: "invalid",
        paidBy: "invalid",
        mode: "invalid",
        participants: "none",
      },
    });
  });
});

describe("storedFormValues", () => {
  const stored = {
    description: "Dinner",
    amountMinor: 3050,
    spentOn: "2026-12-01",
    paidBy: B,
  };

  it("fills the form from an even split; shares start at 1 for everyone", () => {
    const values = storedFormValues(
      { ...stored, splitMode: "even", shares: [{ userId: A, inputValue: null }] },
      { currency: "EUR", people: [A, B, C] },
    );
    expect(values).toEqual({
      description: "Dinner",
      amount: "30.50",
      currency: "EUR",
      spentOn: "2026-12-01",
      paidBy: B,
      mode: "even",
      participants: [A],
      values: {
        [valueField("shares", A)]: "1",
        [valueField("shares", B)]: "1",
        [valueField("shares", C)]: "1",
      },
    });
  });

  it.each([
    ["shares", 2, "2"],
    ["percent", 3333, "33.33"],
    ["percent", 5000, "50.00"],
    ["exact", 1525, "15.25"],
    ["exact", 0, "0.00"],
  ] as const)("shows a stored %s value %i as %j", (mode, inputValue, shown) => {
    const values = storedFormValues(
      { ...stored, splitMode: mode, shares: [{ userId: C, inputValue }] },
      { currency: "EUR", people: [A, C] },
    );
    expect(values.mode).toBe(mode);
    expect(values.participants).toEqual([C]);
    expect(values.values[valueField(mode, C)]).toBe(shown);
  });

  it("uses the currency's digits and reads back to the same expense", () => {
    const yen = storedFormValues(
      {
        ...stored,
        amountMinor: 1500,
        splitMode: "exact",
        shares: [{ userId: A, inputValue: 1500 }],
      },
      { currency: "JPY", people: [A] },
    );
    expect(yen.amount).toBe("1500");
    expect(yen.currency).toBe("JPY");
    expect(yen.values[valueField("exact", A)]).toBe("1500");
    const yenAgain = parseExpenseForm(form(yen), foreign);
    expect(yenAgain.ok && yenAgain.data).toMatchObject({ amountMinor: 1500, currency: "JPY" });

    const shares = [
      { userId: A, inputValue: 3334 },
      { userId: B, inputValue: 3333 },
      { userId: C, inputValue: 3333 },
    ];
    const values = storedFormValues(
      { ...stored, amountMinor: 10000, splitMode: "percent", shares },
      { currency: "EUR", people: [A, B, C] },
    );
    const result = parseExpenseForm(form(values), context);
    expect(result.ok && result.data.shares.map((s) => s.inputValue)).toEqual([3334, 3333, 3333]);
  });
});

describe("todayIso", () => {
  it("formats the local calendar date", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

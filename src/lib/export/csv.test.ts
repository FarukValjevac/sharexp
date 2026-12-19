import { describe, expect, it } from "vitest";
import { csvAttachment, csvCell, toCsv } from "./csv";

describe("csvCell", () => {
  it("leaves plain text as it is", () => {
    expect(csvCell("Dinner")).toBe("Dinner");
    expect(csvCell("")).toBe("");
    expect(csvCell("1234.50")).toBe("1234.50");
    expect(csvCell("Café für alle")).toBe("Café für alle");
  });

  it("quotes fields with a comma, a quote, CR or LF and doubles the quotes", () => {
    expect(csvCell("Bread, butter")).toBe('"Bread, butter"');
    expect(csvCell('The "big" one')).toBe('"The ""big"" one"');
    expect(csvCell('"')).toBe('""""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("two\r\nlines")).toBe('"two\r\nlines"');
  });

  it.each(["=", "+", "-", "@", "\t", "\r"])(
    "prefixes a cell starting with %j with a quote mark",
    (start) => {
      const cell = csvCell(`${start}SUM(A1:A2)`);
      // The cell, read back, starts with ' so spreadsheets show it as text.
      const unquoted = cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell;
      expect(unquoted).toBe(`'${start}SUM(A1:A2)`);
    },
  );

  it("quotes a guarded cell when it needs quoting", () => {
    expect(csvCell('=HYPERLINK("http://x.test","a")')).toBe(
      `"'=HYPERLINK(""http://x.test"",""a"")"`,
    );
    expect(csvCell("\rcmd")).toBe(`"'\rcmd"`);
    expect(csvCell("\tcmd")).toBe("'\tcmd");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@user")).toBe("'@user");
    expect(csvCell("+49 30")).toBe("'+49 30");
  });

  it("guards only the first character", () => {
    expect(csvCell("a=b")).toBe("a=b");
    expect(csvCell("me@example.test")).toBe("me@example.test");
    expect(csvCell(" =1")).toBe(" =1");
  });
});

describe("toCsv", () => {
  it("joins cells with commas and ends every line with CRLF", () => {
    expect(
      toCsv([
        ["type", "description"],
        ["expense", "Bread, butter"],
        ["payment", ""],
      ]),
    ).toBe('type,description\r\nexpense,"Bread, butter"\r\npayment,\r\n');
  });

  it("writes nothing for no rows", () => {
    expect(toCsv([])).toBe("");
  });
});

describe("csvAttachment", () => {
  it("names the file after the group, ASCII first and UTF-8 for the rest", () => {
    expect(csvAttachment("Flat share")).toBe(
      `attachment; filename="flat-share.csv"; filename*=UTF-8''Flat%20share.csv`,
    );
  });

  it("keeps an ASCII fallback for names with accents or symbols", () => {
    expect(csvAttachment("Wohnung Köln")).toBe(
      `attachment; filename="wohnung-koln.csv"; filename*=UTF-8''Wohnung%20K%C3%B6ln.csv`,
    );
    expect(csvAttachment(`Trip "2026"; 'big' (*)!`)).toBe(
      `attachment; filename="trip-2026-big.csv"; filename*=UTF-8''Trip%20%222026%22%3B%20%27big%27%20%28%2A%29%21.csv`,
    );
  });

  it("falls back to a generic name when nothing ASCII is left", () => {
    expect(csvAttachment("家族")).toBe(
      `attachment; filename="group.csv"; filename*=UTF-8''%E5%AE%B6%E6%97%8F.csv`,
    );
  });

  it("never lets a path separator through", () => {
    const header = csvAttachment("../etc/passwd");
    expect(header).toContain('filename="etc-passwd.csv"');
    expect(header).toContain("filename*=UTF-8''..%2Fetc%2Fpasswd.csv");
  });
});

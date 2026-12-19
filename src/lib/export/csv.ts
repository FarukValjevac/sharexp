/**
 * CSV as RFC 4180 describes it: comma-separated, CRLF line ends, a field that holds a comma, a
 * double quote, CR or LF is put in double quotes with its quotes doubled. Cells that a spreadsheet
 * would run as a formula are made text first.
 */

/** First characters that make Excel, LibreOffice or Google Sheets read a cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

/**
 * One field: a value starting with `=`, `+`, `-`, `@`, a tab or CR gets a leading `'` (so it is shown
 * as text, never run), then the field is quoted when it needs to be.
 */
export function csvCell(value: string): string {
  const guarded = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

/** The rows as CSV text; every line, the last one too, ends with CRLF. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}

/** RFC 5987 percent-encoding: `encodeURIComponent` leaves `'()*!`, which `attr-char` does not allow. */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*!]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * The `Content-Disposition` header for downloading `<name>.csv`: a plain ASCII `filename` (accents
 * dropped, everything else but letters and digits turned into `-`) for old clients and the exact
 * name as UTF-8 in `filename*`.
 */
export function csvAttachment(name: string): string {
  const ascii =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "group";
  return `attachment; filename="${ascii}.csv"; filename*=UTF-8''${encodeRfc5987(`${name}.csv`)}`;
}

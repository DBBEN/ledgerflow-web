import { parseCsv } from "@/lib/csv";
import { toDecimal } from "@/lib/money";

// Bank statement files as downloaded from online banking: CSV (any bank's columns, mapped by
// the user, with a best guess first) or OFX/QFX. Parsing runs in the browser so the user sees a
// preview; the database checks every line again and removes duplicates.

export type StatementRow = { txn_date: string; description: string; reference: string; amount: string };

export type DateFormat = "ymd" | "mdy" | "dmy";
export type CsvMapping = {
  date: number;
  description: number;
  reference: number | null;
  // "single": one signed amount column; "split": money out and money in in two columns.
  amountMode: "single" | "split";
  amount: number | null;
  moneyOut: number | null;
  moneyIn: number | null;
  dateFormat: DateFormat;
  // Some exports show withdrawals as positive amounts in a single column.
  invert: boolean;
  headerRow: boolean;
};

export type ParsedFile =
  | { format: "csv"; table: string[][] }
  | { format: "ofx"; rows: StatementRow[] };

export function parseStatementFile(name: string, text: string): ParsedFile {
  if (/\.(ofx|qfx)$/i.test(name) || /<OFX>/i.test(text)) return { format: "ofx", rows: parseOfx(text) };
  return { format: "csv", table: parseCsv(text).filter((r) => r.some((c) => c.trim() !== "")) };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number) {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

// 2026-10-05, 10/05/2026 (mdy or dmy), 05-Oct-2026, Oct 5, 2026, 20261005.
export function parseStatementDate(value: string, format: DateFormat): string | null {
  const v = value.trim();
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) return format === "dmy" ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  m = v.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ,]+(\d{2,4})$/);
  if (m && MONTHS.includes(m[2].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = v.match(/^([A-Za-z]{3})[A-Za-z]*\.? (\d{1,2}),? (\d{4})$/);
  if (m && MONTHS.includes(m[1].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return null;
}

// "₱1,234.50", "PHP 1,234.50", "(1,234.50)", "1,234.50 DR", "-50" → signed decimal string.
export function parseStatementAmount(value: string): string | null {
  let v = value.trim().replace(/[₱,\s]|PHP/gi, "");
  if (v === "" || v === "-") return null;
  let sign = 1;
  if (/^\(.*\)$/.test(v)) {
    sign = -1;
    v = v.slice(1, -1);
  }
  if (/DR$/i.test(v)) {
    sign = -sign;
    v = v.slice(0, -2);
  } else if (/CR$/i.test(v)) {
    v = v.slice(0, -2);
  }
  if (!/^[-+]?\d+(\.\d+)?$/.test(v)) return null;
  const amount = toDecimal(v).times(sign);
  return amount.toDecimalPlaces(2).equals(amount) ? amount.toFixed(2) : null;
}

const has = (header: string, ...words: string[]) => words.some((w) => header.includes(w));

// A first guess from the header row; the user can change every column before importing.
export function guessMapping(table: string[][]): CsvMapping {
  const headers = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  const find = (...words: string[]) => {
    const i = headers.findIndex((h) => has(h, ...words));
    return i === -1 ? null : i;
  };
  const moneyOut = find("withdrawal", "debit", "money out", "paid out");
  const moneyIn = find("deposit", "credit", "money in", "paid in");
  const amount = find("amount");
  const sample = table.slice(1, 6).map((r) => r[find("date") ?? 0] ?? "");
  const dayFirst = sample.some((d) => {
    const m = d.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]/);
    return m ? +m[1] > 12 : false;
  });
  return {
    date: find("date") ?? 0,
    description: find("description", "particular", "details", "narration", "remarks", "memo", "payee") ?? 1,
    reference: find("reference", "ref", "check", "cheque"),
    amountMode: moneyOut !== null && moneyIn !== null && amount === null ? "split" : "single",
    amount: amount ?? (moneyOut === null || moneyIn === null ? 2 : null),
    moneyOut,
    moneyIn,
    dateFormat: dayFirst ? "dmy" : "mdy",
    invert: false,
    headerRow: headers.some((h) => has(h, "date", "amount", "description")),
  };
}

export function mapCsvRows(table: string[][], mapping: CsvMapping) {
  const rows: StatementRow[] = [];
  const errors: { line: number; message: string }[] = [];
  table.forEach((r, i) => {
    if (mapping.headerRow && i === 0) return;
    const line = i + 1;
    const date = parseStatementDate(r[mapping.date] ?? "", mapping.dateFormat);
    let amount: string | null;
    if (mapping.amountMode === "split") {
      const out = parseStatementAmount(r[mapping.moneyOut ?? -1] ?? "");
      const inn = parseStatementAmount(r[mapping.moneyIn ?? -1] ?? "");
      amount = inn && !toDecimal(inn).isZero() ? toDecimal(inn).abs().toFixed(2) : out ? toDecimal(out).abs().negated().toFixed(2) : null;
    } else {
      const a = parseStatementAmount(r[mapping.amount ?? -1] ?? "");
      amount = a && mapping.invert ? toDecimal(a).negated().toFixed(2) : a;
    }
    const description = (r[mapping.description] ?? "").trim();
    const reference = mapping.reference === null ? "" : (r[mapping.reference] ?? "").trim();
    if (!date) return errors.push({ line, message: "date not recognized" });
    if (!amount || toDecimal(amount).isZero()) return errors.push({ line, message: "no amount" });
    if (!description && !reference) return errors.push({ line, message: "no description" });
    rows.push({ txn_date: date, description: description || reference, reference, amount });
  });
  return { rows, errors };
}

function ofxField(block: string, tag: string) {
  const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"));
  return m ? m[1].trim() : "";
}

// OFX 1.x (SGML, closing tags optional) and 2.x (XML): every <STMTTRN>.
export function parseOfx(text: string): StatementRow[] {
  const rows: StatementRow[] = [];
  for (const m of text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const block = m[1];
    const date = parseStatementDate(ofxField(block, "DTPOSTED"), "ymd");
    const amount = parseStatementAmount(ofxField(block, "TRNAMT"));
    const name = ofxField(block, "NAME");
    const memo = ofxField(block, "MEMO");
    if (!date || !amount || toDecimal(amount).isZero()) continue;
    rows.push({
      txn_date: date,
      description: [name, memo].filter(Boolean).join(" — ") || ofxField(block, "TRNTYPE"),
      reference: ofxField(block, "CHECKNUM") || ofxField(block, "REFNUM") || ofxField(block, "FITID"),
      amount,
    });
  }
  return rows;
}

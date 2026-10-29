import { describe, expect, it } from "vitest";
import { guessMapping, mapCsvRows, parseOfx, parseStatementAmount, parseStatementDate, parseStatementFile } from "./statement";

describe("statement parsing", () => {
  it("reads common date formats", () => {
    expect(parseStatementDate("2026-10-05", "mdy")).toBe("2026-10-05");
    expect(parseStatementDate("10/05/2026", "mdy")).toBe("2026-10-05");
    expect(parseStatementDate("05/10/2026", "dmy")).toBe("2026-10-05");
    expect(parseStatementDate("05-Oct-2026", "mdy")).toBe("2026-10-05");
    expect(parseStatementDate("Oct 5, 2026", "mdy")).toBe("2026-10-05");
    expect(parseStatementDate("20261005120000[+8:PHT]", "ymd")).toBe("2026-10-05");
    expect(parseStatementDate("02/30/2026", "mdy")).toBeNull();
  });

  it("reads amounts with currency signs, parentheses and DR/CR", () => {
    expect(parseStatementAmount("₱1,234.50")).toBe("1234.50");
    expect(parseStatementAmount("PHP -50")).toBe("-50.00");
    expect(parseStatementAmount("(1,000.00)")).toBe("-1000.00");
    expect(parseStatementAmount("300.00 DR")).toBe("-300.00");
    expect(parseStatementAmount("18.75CR")).toBe("18.75");
    expect(parseStatementAmount("1.005")).toBeNull();
    expect(parseStatementAmount("")).toBeNull();
  });

  it("guesses split debit/credit columns and maps rows", () => {
    const table = [
      ["Posting Date", "Description", "Reference No.", "Debit", "Credit", "Running Balance"],
      ["13/10/2026", "MERALCO BILLS PAYMENT", "778812", "3,360.00", "", "96,640.00"],
      ["14/10/2026", "DEPOSIT", "", "", "11,200.00", "107,840.00"],
      ["15/10/2026", "", "", "", "", ""],
    ];
    const mapping = guessMapping(table);
    expect(mapping).toMatchObject({ date: 0, description: 1, reference: 2, amountMode: "split", moneyOut: 3, moneyIn: 4, dateFormat: "dmy" });
    const { rows, errors } = mapCsvRows(table, mapping);
    expect(rows).toEqual([
      { txn_date: "2026-10-13", description: "MERALCO BILLS PAYMENT", reference: "778812", amount: "-3360.00" },
      { txn_date: "2026-10-14", description: "DEPOSIT", reference: "", amount: "11200.00" },
    ]);
    expect(errors).toEqual([{ line: 4, message: "no amount" }]);
  });

  it("guesses a single signed amount column", () => {
    const mapping = guessMapping([["Date", "Details", "Amount"], ["2026-10-01", "Interest", "12.50"]]);
    expect(mapping).toMatchObject({ amountMode: "single", amount: 2, reference: null });
  });

  it("reads OFX statements, with or without closing tags", () => {
    const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261012<TRNAMT>-3360.00<FITID>A1<NAME>MERALCO<MEMO>Bills payment
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261028<TRNAMT>18.75<FITID>A2<NAME>INTEREST EARNED</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    expect(parseOfx(ofx)).toEqual([
      { txn_date: "2026-10-12", description: "MERALCO — Bills payment", reference: "A1", amount: "-3360.00" },
      { txn_date: "2026-10-28", description: "INTEREST EARNED", reference: "A2", amount: "18.75" },
    ]);
    expect(parseStatementFile("stmt.qfx", ofx).format).toBe("ofx");
    expect(parseStatementFile("stmt.csv", "Date,Amount\n2026-10-01,5").format).toBe("csv");
  });
});

import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvObjects, toCsv } from "./csv";

describe("csv", () => {
  it("parses quoted fields, escaped quotes and newlines", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n"multi\nline",2\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["multi\nline", "2"],
    ]);
  });

  it("maps rows to header keys and skips blank lines", () => {
    expect(parseCsvObjects("﻿Display_Name , TIN\nAcme,123-456-789\n\n")).toEqual([{ display_name: "Acme", tin: "123-456-789" }]);
  });

  it("round-trips and neutralizes formulas", () => {
    const csv = toCsv(["name", "note"], [{ name: "Acme, Inc.", note: "=HYPERLINK(1)" }, { name: "-5", note: null }]);
    expect(csv).toBe('name,note\r\n"Acme, Inc.",\'=HYPERLINK(1)\r\n-5,\r\n');
    expect(parseCsvObjects(csv)[0].name).toBe("Acme, Inc.");
  });
});

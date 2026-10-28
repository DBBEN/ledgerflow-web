import { describe, expect, it } from "vitest";
import { messageForDbError } from "./errors";

describe("messageForDbError", () => {
  it("passes through ledger messages raised by the database", () => {
    expect(
      messageForDbError({ code: "LF001", message: "Transactions dated on or before the lock date (2026-03-31) cannot be created or changed" }),
    ).toContain("lock date");
    expect(messageForDbError({ code: "LF005", message: "Line 2: choose an account" })).toBe("Line 2: choose an account");
  });

  it("turns permission errors into a plain message", () => {
    expect(messageForDbError({ code: "42501", message: "Missing permission accountant.journals.post" })).toBe(
      "You don't have permission to do that.",
    );
  });

  it("explains unique violations by constraint", () => {
    expect(
      messageForDbError({ code: "23505", message: 'duplicate key value violates unique constraint "organizations_slug_key"' }),
    ).toBe("That web address is already taken.");
  });

  it("hides unknown errors", () => {
    expect(messageForDbError({ code: "XX000", message: "internal stack trace" })).toBe(
      "Something went wrong. Please try again.",
    );
  });
});

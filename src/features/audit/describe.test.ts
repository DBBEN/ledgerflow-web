import { describe, expect, it } from "vitest";
import { describeEvent } from "./describe";
import type { AuditEvent } from "./queries";

const event = (overrides: Partial<AuditEvent>): AuditEvent => ({
  id: 1,
  tableName: "documents",
  recordId: "x",
  action: "update",
  actorName: "Ana",
  occurredAt: "2026-02-01T00:00:00Z",
  changedColumns: [],
  oldData: null,
  newData: null,
  ...overrides,
});

describe("describeEvent", () => {
  it("describes posting, sending and voiding", () => {
    expect(
      describeEvent(event({ changedColumns: ["status"], oldData: { status: "draft" }, newData: { status: "posted", number: "JV-00001", document_type: "journal" } })),
    ).toBe("Posted as JV-00001");
    expect(
      describeEvent(event({ changedColumns: ["status"], oldData: { status: "draft" }, newData: { status: "open", number: "QT-00001", document_type: "quote" } })),
    ).toBe("Sent as QT-00001");
    expect(describeEvent(event({ oldData: { status: "posted" }, newData: { status: "void", void_reason: "Duplicate" } }))).toBe("Voided: Duplicate");
  });

  it("describes settlement and re-posting", () => {
    expect(
      describeEvent(event({ changedColumns: ["status", "balance_due"], oldData: { status: "open" }, newData: { status: "paid", document_type: "invoice" } })),
    ).toBe("Paid after a payment or credit");
    expect(
      describeEvent(event({ changedColumns: ["current_entry_id"], oldData: { status: "open", current_entry_id: "e1" }, newData: { status: "open" } })),
    ).toBe("Edited and re-posted");
  });

  it("hides changes to system-maintained columns only", () => {
    expect(describeEvent(event({ changedColumns: ["subtotal", "total", "tax_profile_id"], oldData: { status: "draft" }, newData: { status: "draft" } }))).toBeNull();
    expect(
      describeEvent(event({ changedColumns: ["due_date", "total"], oldData: { status: "draft" }, newData: { status: "draft" } })),
    ).toBe("Edited due date");
  });

  it("describes other tables generically", () => {
    expect(describeEvent(event({ tableName: "accounts", changedColumns: ["name"], newData: { name: "Cash Drawer" } }))).toBe(
      "Changed account Cash Drawer (name)",
    );
  });
});

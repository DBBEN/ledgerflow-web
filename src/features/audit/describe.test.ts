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
  it("describes posting and voiding", () => {
    expect(
      describeEvent(event({ changedColumns: ["status", "number"], oldData: { status: "draft" }, newData: { status: "posted", number: "JV-00001" } })),
    ).toBe("Posted as JV-00001");
    expect(
      describeEvent(event({ oldData: { status: "posted" }, newData: { status: "void", void_reason: "Duplicate" } })),
    ).toBe("Voided: Duplicate");
  });

  it("describes edits of posted documents", () => {
    expect(
      describeEvent(event({ changedColumns: ["current_entry_id"], oldData: { status: "posted" }, newData: { status: "posted" } })),
    ).toBe("Edited and re-posted");
  });

  it("describes other tables generically", () => {
    expect(
      describeEvent(event({ tableName: "accounts", changedColumns: ["name"], newData: { name: "Cash Drawer" } })),
    ).toBe("Changed account Cash Drawer (name)");
  });
});

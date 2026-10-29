import { describe, expect, it } from "vitest";
import { documentEmailDefaults, reminderEmailDefaults } from "./email-content";

const base = { number: "INV-00012", contactName: "Acme", balance: "1120", dueDate: "2026-11-14", currency: "PHP", sellerName: "Bayani Trading Corp." };

describe("email content", () => {
  it("writes the document email", () => {
    const e = documentEmailDefaults({ label: "Invoice", number: "INV-00012", contactName: "Acme", total: "1120", dueDate: "2026-11-14", currency: "PHP", sellerName: "Bayani" });
    expect(e.subject).toBe("Invoice INV-00012 from Bayani");
    expect(e.message).toContain("for ₱1,120.00, due 2026-11-14");
  });

  it("reminds before, on and after the due date", () => {
    expect(reminderEmailDefaults({ ...base, today: "2026-11-11" })).toMatchObject({ subject: "Reminder: invoice INV-00012 from Bayani Trading Corp." });
    expect(reminderEmailDefaults({ ...base, today: "2026-11-11" }).message).toContain("is due on 2026-11-14. The balance of ₱1,120.00 is still open");
    expect(reminderEmailDefaults({ ...base, today: "2026-11-14" }).message).toContain("is due today");
    const late = reminderEmailDefaults({ ...base, today: "2026-11-21" });
    expect(late.subject).toBe("Overdue: invoice INV-00012 from Bayani Trading Corp.");
    expect(late.message).toContain("was due on 2026-11-14 (7 days ago)");
  });
});

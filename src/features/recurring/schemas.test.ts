import { describe, expect, it } from "vitest";
import { describeFrequency, recurringScheduleSchema, toFormValues, toRpcSettings, type RecurringScheduleInput } from "./schemas";

const base: RecurringScheduleInput = {
  name: "Acme retainer",
  frequency: "monthly",
  intervalCount: "1",
  startDate: "2026-01-31",
  ends: "never",
  endDate: "",
  maxOccurrences: "",
  autoPost: true,
  autoSend: false,
};

describe("recurring schedule schema", () => {
  it("maps the end choice to an end date or a count", () => {
    const never = toRpcSettings(recurringScheduleSchema.parse(base));
    expect([never.end_date, never.max_occurrences]).toEqual([null, null]);
    const onDate = toRpcSettings(recurringScheduleSchema.parse({ ...base, ends: "on_date", endDate: "2026-12-31", maxOccurrences: "5" }));
    expect([onDate.end_date, onDate.max_occurrences]).toEqual(["2026-12-31", null]);
    const after = toRpcSettings(recurringScheduleSchema.parse({ ...base, ends: "after", maxOccurrences: "12" }));
    expect([after.end_date, after.max_occurrences, after.interval_count]).toEqual([null, 12, 1]);
  });

  it("rejects an end before the start, a bad count and auto-send without posting", () => {
    expect(recurringScheduleSchema.safeParse({ ...base, ends: "on_date", endDate: "2026-01-01" }).success).toBe(false);
    expect(recurringScheduleSchema.safeParse({ ...base, ends: "after", maxOccurrences: "0" }).success).toBe(false);
    expect(recurringScheduleSchema.safeParse({ ...base, intervalCount: "53" }).success).toBe(false);
    expect(recurringScheduleSchema.safeParse({ ...base, autoPost: false, autoSend: true }).success).toBe(false);
  });

  it("round-trips a stored schedule", () => {
    const stored = { name: "Rent", frequency: "monthly", interval_count: 3, start_date: "2026-02-01", end_date: null, max_occurrences: 4, auto_post: true, auto_send: true };
    expect(toRpcSettings(recurringScheduleSchema.parse(toFormValues(stored)))).toEqual({
      name: "Rent", frequency: "monthly", interval_count: 3, start_date: "2026-02-01", end_date: null, max_occurrences: 4, auto_post: true, auto_send: true,
    });
  });

  it("describes the frequency", () => {
    expect(describeFrequency("monthly", 1)).toBe("Every month");
    expect(describeFrequency("weekly", 2)).toBe("Every 2 weeks");
  });
});

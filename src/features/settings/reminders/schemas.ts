import { z } from "zod";

// The days, relative to the due date, a reminder can be sent on (negative = before).
export const REMINDER_DAY_OPTIONS = [-7, -3, 0, 1, 3, 7, 14, 30, 60] as const;

export function reminderDayLabel(day: number) {
  if (day === 0) return "On the due date";
  const n = Math.abs(day);
  return `${n} day${n === 1 ? "" : "s"} ${day < 0 ? "before" : "after"} the due date`;
}

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  days: z
    .array(z.number().int().min(-30).max(365))
    .max(6, "Choose up to 6 days")
    .refine((d) => new Set(d).size === d.length, "Choose each day once"),
});

export type ReminderSettings = z.output<typeof reminderSettingsSchema>;

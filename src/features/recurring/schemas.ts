import { z } from "zod";

export const FREQUENCIES = ["weekly", "monthly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

const UNITS: Record<Frequency, [string, string]> = { weekly: ["week", "weeks"], monthly: ["month", "months"], yearly: ["year", "years"] };

// "Every month", "Every 2 weeks".
export function describeFrequency(frequency: string, interval: number) {
  const unit = UNITS[frequency as Frequency] ?? ["period", "periods"];
  return interval === 1 ? `Every ${unit[0]}` : `Every ${interval} ${unit[1]}`;
}

const wholeNumber = (min: number, max: number, message: string) =>
  z.string().trim().refine((v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max, message);

export const recurringScheduleSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(120),
    frequency: z.enum(FREQUENCIES),
    intervalCount: wholeNumber(1, 52, "Enter 1 to 52"),
    startDate: z.iso.date("Choose the first date"),
    ends: z.enum(["never", "on_date", "after"]),
    endDate: z.union([z.iso.date(), z.literal("")]),
    maxOccurrences: z.string().trim(),
    autoPost: z.boolean(),
    autoSend: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.ends === "on_date" && !v.endDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "Choose the end date" });
    if (v.ends === "on_date" && v.endDate && v.endDate < v.startDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "The end date must be on or after the first date" });
    }
    if (v.ends === "after" && !wholeNumber(1, 1000, "").safeParse(v.maxOccurrences).success) {
      ctx.addIssue({ code: "custom", path: ["maxOccurrences"], message: "Enter 1 to 1000" });
    }
    if (v.autoSend && !v.autoPost) ctx.addIssue({ code: "custom", path: ["autoSend"], message: "Only posted invoices can be sent" });
  });

export type RecurringScheduleInput = z.input<typeof recurringScheduleSchema>;
export type RecurringScheduleValues = z.output<typeof recurringScheduleSchema>;

export function toRpcSettings(v: RecurringScheduleValues) {
  return {
    name: v.name,
    frequency: v.frequency,
    interval_count: Number(v.intervalCount),
    start_date: v.startDate,
    end_date: v.ends === "on_date" ? v.endDate : null,
    max_occurrences: v.ends === "after" ? Number(v.maxOccurrences) : null,
    auto_post: v.autoPost,
    auto_send: v.autoPost && v.autoSend,
  };
}

export function toFormValues(s: {
  name: string;
  frequency: string;
  interval_count: number;
  start_date: string;
  end_date: string | null;
  max_occurrences: number | null;
  auto_post: boolean;
  auto_send: boolean;
}): RecurringScheduleInput {
  return {
    name: s.name,
    frequency: (FREQUENCIES as readonly string[]).includes(s.frequency) ? (s.frequency as Frequency) : "monthly",
    intervalCount: String(s.interval_count),
    startDate: s.start_date,
    ends: s.end_date ? "on_date" : s.max_occurrences ? "after" : "never",
    endDate: s.end_date ?? "",
    maxOccurrences: s.max_occurrences ? String(s.max_occurrences) : "",
    autoPost: s.auto_post,
    autoSend: s.auto_send,
  };
}

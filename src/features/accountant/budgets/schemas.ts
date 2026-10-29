import { z } from "zod";

export const newBudgetSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(120),
  fiscalYearStart: z.iso.date("Choose the fiscal year"),
  startFrom: z.enum(["blank", "last_year"]),
});

export type NewBudgetInput = z.input<typeof newBudgetSchema>;

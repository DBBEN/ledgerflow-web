import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

export const rateSchema = z.object({
  currencyCode: z.string().trim().length(3, "Choose a currency"),
  rateDate: z.iso.date("Choose a date"),
  rate: z
    .string()
    .trim()
    .refine((v) => isMoneyString(v, 10) && toDecimal(v).gt(0), "Enter the rate in your base currency for 1 unit"),
});

export type RateInput = z.input<typeof rateSchema>;

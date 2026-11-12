import { z } from "zod";
import { isMoneyString } from "@/lib/money";

export const COST_BASIS_LABELS = {
  per_hour: "Per hour",
  per_unit: "Per unit of material",
  fixed: "Fixed per run",
} as const;
export type CostBasis = keyof typeof COST_BASIS_LABELS;

export const processSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(120),
    description: z.string().trim().max(500),
    costBasis: z.enum(["per_hour", "per_unit", "fixed"]),
    rate: z.string().trim().refine((v) => v === "" || isMoneyString(v, 4), "Enter a rate like 150.00"),
    unit: z.string().trim().max(20),
    isActive: z.boolean(),
  })
  .refine((v) => v.costBasis !== "per_unit" || v.unit !== "", { message: "Enter the material unit (g, m, sheet)", path: ["unit"] });

export type ProcessInput = z.input<typeof processSchema>;

export const EMPTY_PROCESS: ProcessInput = { name: "", description: "", costBasis: "per_hour", rate: "", unit: "", isActive: true };

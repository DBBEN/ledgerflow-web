import { z } from "zod";
import { isMoneyString } from "@/lib/money";
import { numericArg } from "@/lib/supabase/rpc-args";

const price = z.string().trim().refine((v) => v === "" || isMoneyString(v, 4), "Enter a price like 1,250.00");

export const itemSchema = z.object({
  itemType: z.enum(["service", "non_inventory"]),
  name: z.string().trim().min(1, "Enter a name").max(200),
  sku: z.string().trim().max(60),
  description: z.string().trim().max(1000),
  unit: z.string().trim().max(20),
  salesPrice: price,
  salesAccountId: z.string(),
  salesTaxCodeId: z.string(),
});
export type ItemInput = z.input<typeof itemSchema>;
export type ItemValues = z.output<typeof itemSchema>;

export const ITEM_TYPE_LABELS = { service: "Service", non_inventory: "Goods (not tracked)" } as const;

export const ITEM_CSV_COLUMNS = [
  "name", "sku", "item_type", "description", "unit", "sales_price", "purchase_price", "sales_account_code", "sales_tax_code",
] as const;

export function toItemRow(v: ItemValues) {
  return {
    item_type: v.itemType,
    name: v.name,
    sku: v.sku || null,
    description: v.description || null,
    unit: v.unit || null,
    sales_price: numericArg(v.salesPrice ? v.salesPrice.replace(/,/g, "") : null),
    sales_account_id: v.salesAccountId || null,
    sales_tax_code_id: v.salesTaxCodeId || null,
  };
}

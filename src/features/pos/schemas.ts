import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

const amount = (message: string) => z.string().trim().refine((v) => isMoneyString(v, 2) && !toDecimal(v).isNegative(), message);

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  warehouseId: z.string().min(1, "Choose a warehouse"),
  cashAccountId: z.string().min(1, "Choose the cash drawer account"),
  cardAccountId: z.string(),
  receiptFooter: z.string().trim().max(500),
  isActive: z.boolean(),
});
export type RegisterInput = z.input<typeof registerSchema>;

export const openSessionSchema = z.object({ registerId: z.string().min(1), openingFloat: amount("Count the cash in the drawer") });
export const closeSessionSchema = z.object({ countedCash: amount("Count the cash in the drawer"), notes: z.string().trim().max(500) });

export const saleSchema = z.object({
  contactId: z.string(),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1),
        quantity: z.string().refine((v) => isMoneyString(v, 6) && toDecimal(v).gt(0), "Quantity must be more than zero"),
        discountPercent: z.string().refine((v) => v === "" || (isMoneyString(v, 2) && toDecimal(v).gte(0) && toDecimal(v).lt(100)), "0 to 99.99"),
      }),
    )
    .min(1, "Add at least one item"),
  payment: z.object({
    option: z.string().min(1, "Choose how the customer pays"),
    tendered: z.string().refine((v) => v === "" || isMoneyString(v, 2), "Enter the cash received"),
    reference: z.string().trim().max(100),
  }),
});
export type SaleInput = z.input<typeof saleSchema>;

export function toRpcSale(v: z.output<typeof saleSchema>) {
  return {
    contact_id: v.contactId,
    lines: v.lines.map((l) => ({
      item_id: l.itemId,
      quantity: l.quantity,
      discount_rate: l.discountPercent ? toDecimal(l.discountPercent).div(100).toString() : "0",
    })),
    payment: { option: v.payment.option, tendered: v.payment.tendered.replace(/,/g, ""), reference: v.payment.reference },
  };
}

// Notes and coins for the "quick cash" buttons (PHP).
export const QUICK_CASH = ["100", "200", "500", "1000"];

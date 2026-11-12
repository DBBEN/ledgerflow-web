import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

export const warehouseSchema = z.object({
  code: z.string().trim().min(1, "Enter a code").max(20),
  name: z.string().trim().min(1, "Enter a name").max(120),
  address: z.string().trim().max(500),
  parentId: z.string(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
});
export type WarehouseInput = z.input<typeof warehouseSchema>;
export const EMPTY_WAREHOUSE: WarehouseInput = { code: "", name: "", address: "", parentId: "", isDefault: false, isActive: true };

export const STOCK_KINDS = {
  inventory_adjustment: { label: "Inventory adjustment", plural: "Adjustments", segment: "adjustments" },
  transfer_order: { label: "Transfer order", plural: "Stock transfers", segment: "transfers" },
} as const;
export type StockDocumentType = keyof typeof STOCK_KINDS;

const quantity = z
  .string()
  .trim()
  .refine((v) => isMoneyString(v, 6) && toDecimal(v).gt(0), "Enter a quantity above zero");

export const stockLineSchema = z.object({
  itemId: z.string().min(1, "Choose an item"),
  quantity,
  direction: z.enum(["in", "out"]),
  unitCost: z.string().trim().refine((v) => v === "" || isMoneyString(v, 4), "Enter a cost like 115.00"),
  description: z.string().trim().max(500),
});
export type StockLineInput = z.input<typeof stockLineSchema>;

export const stockDocumentSchema = z
  .object({
    documentType: z.enum(["inventory_adjustment", "transfer_order"]),
    documentDate: z.iso.date("Choose a date"),
    reference: z.string().trim().max(100),
    notes: z.string().trim().max(2000),
    warehouseId: z.string().min(1, "Choose a warehouse"),
    toWarehouseId: z.string(),
    vehicleId: z.string(),
    accountId: z.string(),
    lines: z.array(stockLineSchema).min(1, "Add at least one item"),
  })
  .superRefine((v, ctx) => {
    if (v.documentType === "transfer_order" && !v.toWarehouseId) {
      ctx.addIssue({ code: "custom", path: ["toWarehouseId"], message: "Choose where the stock goes" });
    }
    if (v.documentType === "transfer_order" && v.toWarehouseId && v.toWarehouseId === v.warehouseId) {
      ctx.addIssue({ code: "custom", path: ["toWarehouseId"], message: "Choose a different warehouse" });
    }
  });
export type StockDocumentInput = z.input<typeof stockDocumentSchema>;
export type StockDocumentValues = z.output<typeof stockDocumentSchema>;

export const emptyStockLine = (): StockLineInput => ({ itemId: "", quantity: "1", direction: "out", unitCost: "", description: "" });

export function toRpcStockDocument(v: StockDocumentValues) {
  const transfer = v.documentType === "transfer_order";
  return {
    header: {
      document_date: v.documentDate,
      reference: v.reference,
      notes: v.notes,
      warehouse_id: v.warehouseId,
      to_warehouse_id: transfer ? v.toWarehouseId : "",
      vehicle_id: transfer ? v.vehicleId : "",
      account_id: transfer ? "" : v.accountId,
    },
    lines: v.lines.map((l) => ({
      item_id: l.itemId,
      quantity: l.quantity.replace(/,/g, ""),
      direction: transfer ? null : l.direction,
      unit_cost: !transfer && l.direction === "in" && l.unitCost ? l.unitCost.replace(/,/g, "") : null,
      description: l.description,
    })),
  };
}

export const inventorySettingsSchema = z.object({
  costingMethod: z.enum(["weighted_average", "fifo"]),
  allowNegativeStock: z.boolean(),
});
export type InventorySettingsInput = z.input<typeof inventorySettingsSchema>;

export const COSTING_LABELS = { weighted_average: "Weighted average", fifo: "FIFO (first in, first out)" } as const;

export const MOVEMENT_LABELS: Record<string, string> = {
  purchase: "Purchase",
  purchase_return: "Return to vendor",
  sale: "Sale",
  sale_return: "Customer return",
  adjustment: "Adjustment",
  transfer: "Transfer",
  production: "Production",
  reversal: "Reversal",
};

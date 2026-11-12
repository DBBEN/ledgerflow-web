import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

const positive = (message: string) => z.string().trim().refine((v) => isMoneyString(v, 6) && toDecimal(v).gt(0), message);
const nonNegative = (message: string) => z.string().trim().refine((v) => isMoneyString(v, 6) && !toDecimal(v).isNegative(), message);

export const componentSchema = z.object({ itemId: z.string().min(1, "Choose a material"), quantity: positive("Enter a quantity") });
export const operationSchema = z.object({
  processId: z.string().min(1, "Choose a process"),
  machineId: z.string(),
  quantity: nonNegative("Enter hours or units"),
});
export type ComponentInput = z.input<typeof componentSchema>;
export type OperationInput = z.input<typeof operationSchema>;

export const bomSchema = z.object({
  itemId: z.string().min(1, "Choose the item this BOM makes"),
  name: z.string().trim().min(1, "Enter a name").max(120),
  outputQuantity: positive("Enter how many one run makes"),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  notes: z.string().trim().max(2000),
  components: z.array(componentSchema).min(1, "Add at least one material"),
  operations: z.array(operationSchema).max(50),
});
export type BomInput = z.input<typeof bomSchema>;

export const productionOrderSchema = z.object({
  documentDate: z.iso.date("Choose a date"),
  reference: z.string().trim().max(100),
  notes: z.string().trim().max(2000),
  bomId: z.string().min(1, "Choose a BOM"),
  quantity: positive("Enter how many to make"),
  warehouseId: z.string().min(1, "Choose where materials come from"),
  outputWarehouseId: z.string().min(1, "Choose where finished goods go"),
  components: z.array(componentSchema).min(1, "Add at least one material"),
  operations: z.array(operationSchema).max(50),
});
export type ProductionOrderInput = z.input<typeof productionOrderSchema>;

const clean = (v: string) => v.replace(/,/g, "");

export function toRpcBom(v: z.output<typeof bomSchema>) {
  return {
    bom: { item_id: v.itemId, name: v.name, output_quantity: clean(v.outputQuantity), is_default: v.isDefault, is_active: v.isActive, notes: v.notes },
    components: v.components.map((c) => ({ item_id: c.itemId, quantity: clean(c.quantity) })),
    operations: v.operations.map((o) => ({ process_id: o.processId, machine_id: o.machineId || null, quantity: clean(o.quantity) })),
  };
}

export function toRpcProductionOrder(v: z.output<typeof productionOrderSchema>) {
  return {
    header: {
      document_date: v.documentDate,
      reference: v.reference,
      notes: v.notes,
      bom_id: v.bomId,
      quantity: clean(v.quantity),
      warehouse_id: v.warehouseId,
      output_warehouse_id: v.outputWarehouseId,
    },
    components: v.components.map((c) => ({ item_id: c.itemId, quantity: clean(c.quantity) })),
    operations: v.operations.map((o) => ({ process_id: o.processId, machine_id: o.machineId || null, quantity: clean(o.quantity) })),
  };
}

export type BomOption = {
  id: string;
  name: string;
  itemId: string;
  itemName: string;
  outputQuantity: string;
  components: { itemId: string; quantity: string }[];
  operations: { processId: string; machineId: string | null; quantity: string }[];
};

// The BOM's lines for making `quantity` (fixed-cost steps run once per order).
export function scaleBom(bom: BomOption, quantity: string, fixedProcessIds: Set<string>) {
  const scale = isMoneyString(quantity, 6) && toDecimal(quantity).gt(0) ? toDecimal(quantity).div(bom.outputQuantity) : toDecimal(1);
  const round = (v: string) => toDecimal(v).times(scale).toDecimalPlaces(6).toString();
  return {
    components: bom.components.map((c) => ({ itemId: c.itemId, quantity: round(c.quantity) })),
    operations: bom.operations.map((o) => ({
      processId: o.processId,
      machineId: o.machineId ?? "",
      quantity: fixedProcessIds.has(o.processId) ? "1" : round(o.quantity),
    })),
  };
}

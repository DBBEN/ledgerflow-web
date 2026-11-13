import { z } from "zod";
import { isMoneyString } from "@/lib/money";

const price = z.string().trim().refine((v) => v === "" || isMoneyString(v, 4), "Enter a price like 1,250.00");
const id = z.string();

// One item form for selling, buying and making (Phase 7). Shared by the form and save_item.
export const itemSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(200),
    sku: z.string().trim().max(60),
    barcode: z.string().trim().max(64),
    kind: z.enum(["service", "goods"]),
    trackInventory: z.boolean(),
    unit: z.string().trim().max(20),
    imagePath: z.string(),
    canSell: z.boolean(),
    canPurchase: z.boolean(),
    canMake: z.boolean(),
    showInPos: z.boolean(),
    description: z.string().trim().max(1000),
    salesPrice: price,
    salesAccountId: id,
    salesTaxCodeId: id,
    purchaseDescription: z.string().trim().max(1000),
    purchasePrice: price,
    purchaseAccountId: id,
    purchaseTaxCodeId: id,
    preferredVendorId: id,
    processIds: z.array(z.string()).max(50),
  })
  .refine((v) => v.canSell || v.canPurchase || v.canMake, { message: "Choose at least one", path: ["canSell"] });

export type ItemInput = z.input<typeof itemSchema>;
export type ItemValues = z.output<typeof itemSchema>;

export const EMPTY_ITEM: ItemInput = {
  name: "",
  sku: "",
  barcode: "",
  kind: "goods",
  trackInventory: false,
  unit: "pc",
  imagePath: "",
  canSell: true,
  canPurchase: false,
  canMake: false,
  showInPos: false,
  description: "",
  salesPrice: "",
  salesAccountId: "",
  salesTaxCodeId: "",
  purchaseDescription: "",
  purchasePrice: "",
  purchaseAccountId: "",
  purchaseTaxCodeId: "",
  preferredVendorId: "",
  processIds: [],
};

export const ITEM_TYPE_LABELS = { service: "Service", non_inventory: "Goods", inventory: "Goods (tracked)" } as const;

export function itemTypeOf(v: Pick<ItemValues, "kind" | "trackInventory">) {
  if (v.kind === "service") return "service" as const;
  return v.trackInventory ? ("inventory" as const) : ("non_inventory" as const);
}

// Decimal strings inside the JSON argument (never floats).
const money = (v: string) => v.replace(/,/g, "");

// The p_item argument of save_item.
export function toItemArg(v: ItemValues) {
  return {
    name: v.name,
    sku: v.sku,
    barcode: v.barcode,
    item_type: itemTypeOf(v),
    unit: v.unit,
    image_path: v.imagePath,
    can_sell: v.canSell,
    can_purchase: v.canPurchase,
    can_make: v.canMake,
    show_in_pos: v.showInPos,
    description: v.description,
    sales_price: money(v.salesPrice),
    sales_account_id: v.salesAccountId,
    sales_tax_code_id: v.salesTaxCodeId,
    purchase_description: v.purchaseDescription,
    purchase_price: money(v.purchasePrice),
    purchase_account_id: v.purchaseAccountId,
    purchase_tax_code_id: v.purchaseTaxCodeId,
    preferred_vendor_id: v.preferredVendorId,
  };
}

// Database row → form values.
export function itemToInput(row: {
  name: string;
  sku: string | null;
  barcode: string | null;
  item_type: string;
  unit: string | null;
  image_path: string | null;
  can_sell: boolean;
  can_purchase: boolean;
  can_make: boolean;
  show_in_pos: boolean;
  description: string | null;
  sales_price: string | null;
  sales_account_id: string | null;
  sales_tax_code_id: string | null;
  purchase_description: string | null;
  purchase_price: string | null;
  purchase_account_id: string | null;
  purchase_tax_code_id: string | null;
  preferred_vendor_id: string | null;
  processIds: string[];
}): ItemInput {
  return {
    name: row.name,
    sku: row.sku ?? "",
    barcode: row.barcode ?? "",
    kind: row.item_type === "service" ? "service" : "goods",
    trackInventory: row.item_type === "inventory",
    unit: row.unit ?? "",
    imagePath: row.image_path ?? "",
    canSell: row.can_sell,
    canPurchase: row.can_purchase,
    canMake: row.can_make,
    showInPos: row.show_in_pos,
    description: row.description ?? "",
    salesPrice: row.sales_price ?? "",
    salesAccountId: row.sales_account_id ?? "",
    salesTaxCodeId: row.sales_tax_code_id ?? "",
    purchaseDescription: row.purchase_description ?? "",
    purchasePrice: row.purchase_price ?? "",
    purchaseAccountId: row.purchase_account_id ?? "",
    purchaseTaxCodeId: row.purchase_tax_code_id ?? "",
    preferredVendorId: row.preferred_vendor_id ?? "",
    processIds: row.processIds,
  };
}

// CSV import (unchanged columns; imported items are for selling).
export const ITEM_CSV_COLUMNS = [
  "name", "sku", "item_type", "description", "unit", "sales_price", "purchase_price", "sales_account_code", "sales_tax_code",
] as const;

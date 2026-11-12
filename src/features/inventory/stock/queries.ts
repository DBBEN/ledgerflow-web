import "server-only";
import { createClient } from "@/lib/supabase/server";

// What the adjustment and transfer forms need.
export async function getStockFormLookups(organizationId: string) {
  const supabase = await createClient();
  const [{ data: items }, { data: warehouses }, { data: vehicles }, { data: accounts }, levels] = await Promise.all([
    supabase.from("items").select("id, name, sku, unit").eq("organization_id", organizationId).eq("is_active", true).eq("item_type", "inventory").order("name"),
    supabase.from("warehouses").select("id, code, name, is_default, parent_id").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    supabase
      .from("fleet_assets")
      .select("id, name, plate_number")
      .eq("organization_id", organizationId)
      .eq("kind", "vehicle")
      .eq("status", "active")
      .order("name"),
    supabase
      .from("accounts")
      .select("id, code, name, system_key")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .in("account_type", ["expense", "income", "equity"])
      .order("code"),
    supabase.rpc("stock_on_hand", { p_organization_id: organizationId }),
  ]);
  return {
    items: items ?? [],
    warehouses: warehouses ?? [],
    vehicles: vehicles ?? [],
    accounts: accounts ?? [],
    adjustmentAccountId: (accounts ?? []).find((a) => a.system_key === "inventory_adjustment")?.id ?? "",
    // "item:warehouse" → quantity on hand, for hints next to each line.
    onHand: Object.fromEntries((levels.data ?? []).map((l) => [`${l.item_id}:${l.warehouse_id}`, String(l.quantity)])),
  };
}
export type StockFormLookups = Awaited<ReturnType<typeof getStockFormLookups>>;

export async function getStockDocument(organizationId: string, documentId: string) {
  const supabase = await createClient();
  const [{ data: doc }, { data: lines }, { data: movements }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, document_type, number, status, document_date, reference, notes, total::text, void_reason, vehicle_id, current_entry_id, fleet_assets(name, plate_number)")
      .eq("organization_id", organizationId)
      .eq("id", documentId)
      .maybeSingle(),
    supabase
      .from("document_lines")
      .select(
        "line_no, item_id, description, quantity::text, unit_price::text, stock_direction, account_id, warehouse_id, to_warehouse_id, items(name, unit), accounts(code, name), from:warehouses!document_lines_warehouse_fk(name), to:warehouses!document_lines_to_warehouse_fk(name)",
      )
      .eq("organization_id", organizationId)
      .eq("document_id", documentId)
      .order("line_no"),
    supabase
      .from("stock_movements")
      .select("id, quantity::text, total_cost::text, kind, journal_entry_id, items(name), warehouses(name)")
      .eq("organization_id", organizationId)
      .eq("document_id", documentId)
      .order("created_at"),
  ]);
  if (!doc) return null;
  return { doc, lines: lines ?? [], movements: movements ?? [] };
}
export type StockDocumentDetail = NonNullable<Awaited<ReturnType<typeof getStockDocument>>>;

import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BomOption } from "./schemas";

// Items, processes and machines for the BOM and production forms.
export async function getProductionLookups(organizationId: string) {
  const supabase = await createClient();
  const [{ data: items }, { data: processes }, { data: machines }, { data: warehouses }, { data: boms }, levels] = await Promise.all([
    supabase
      .from("items")
      .select("id, name, sku, unit, can_make")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .eq("item_type", "inventory")
      .order("name"),
    supabase.from("processes").select("id, name, cost_basis, rate::text, unit").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    supabase
      .from("fleet_assets")
      .select("id, name, process_id, hourly_rate::text, status")
      .eq("organization_id", organizationId)
      .eq("kind", "machine")
      .neq("status", "retired")
      .order("name"),
    supabase.from("warehouses").select("id, name, is_default").eq("organization_id", organizationId).eq("is_active", true).order("name"),
    supabase
      .from("boms")
      .select("id, name, item_id, output_quantity::text, is_default, items(name), bom_components(item_id, quantity::text, line_no), bom_operations(process_id, machine_id, quantity::text, line_no)")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),
    supabase.rpc("stock_on_hand", { p_organization_id: organizationId }),
  ]);
  const bomOptions: BomOption[] = (boms ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    itemId: b.item_id,
    itemName: b.items?.name ?? "",
    outputQuantity: b.output_quantity,
    components: [...b.bom_components].sort((x, y) => x.line_no - y.line_no).map((c) => ({ itemId: c.item_id, quantity: c.quantity })),
    operations: [...b.bom_operations].sort((x, y) => x.line_no - y.line_no).map((o) => ({ processId: o.process_id, machineId: o.machine_id, quantity: o.quantity })),
  }));
  return {
    items: items ?? [],
    processes: processes ?? [],
    machines: machines ?? [],
    warehouses: warehouses ?? [],
    boms: bomOptions,
    // "item:warehouse" → { quantity, average cost } for estimates.
    stock: Object.fromEntries(
      (levels.data ?? []).map((l) => [`${l.item_id}:${l.warehouse_id}`, { quantity: String(l.quantity), averageCost: l.average_cost === null ? null : String(l.average_cost) }]),
    ) as Record<string, { quantity: string; averageCost: string | null }>,
  };
}
export type ProductionLookups = Awaited<ReturnType<typeof getProductionLookups>>;

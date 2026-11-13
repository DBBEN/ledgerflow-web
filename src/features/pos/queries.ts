import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";
import { itemImageUrls } from "@/features/items/queries";
import { profileOn } from "@/features/sales/tax-context";
import { getSalesLookups } from "@/features/sales/lookups";

export async function listRegisters(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("pos_registers")
    .select(
      "id, name, warehouse_id, cash_account_id, card_account_id, receipt_footer, is_active, warehouses(name), cash:accounts!pos_registers_cash_account_id_organization_id_fkey(code, name), card:accounts!pos_registers_card_account_id_organization_id_fkey(code, name), pos_sessions(id, status, opened_by, opened_at)",
    )
    .eq("organization_id", organizationId)
    .order("name");
  return (data ?? []).map((r) => ({ ...r, openSession: r.pos_sessions.find((s) => s.status === "open") ?? null }));
}
export type RegisterRow = Awaited<ReturnType<typeof listRegisters>>[number];

// Everything the till screen needs for a session's register.
export async function getTillData(organizationId: string, registerId: string, timeZone: string) {
  const supabase = await createClient();
  const [{ data: register }, { data: items }, { data: methods }, levels, sales] = await Promise.all([
    supabase.from("pos_registers").select("id, name, warehouse_id, card_account_id, receipt_footer, warehouses(name)").eq("id", registerId).single(),
    supabase
      .from("items")
      .select("id, name, sku, barcode, unit, item_type, image_path, sales_price::text, sales_tax_code_id")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .eq("can_sell", true)
      .eq("show_in_pos", true)
      .not("sales_price", "is", null)
      .order("name"),
    supabase.from("payment_methods").select("id, name, kind, qr_path").eq("organization_id", organizationId).eq("is_active", true).order("sort_order"),
    supabase.rpc("stock_on_hand", { p_organization_id: organizationId }),
    getSalesLookups(organizationId),
  ]);
  const warehouseId = register?.warehouse_id;
  const onHand = new Map((levels.data ?? []).filter((l) => l.warehouse_id === warehouseId).map((l) => [l.item_id, String(l.quantity)]));
  const images = await itemImageUrls((items ?? []).flatMap((i) => (i.image_path ? [i.image_path] : [])));
  const qrPaths = (methods ?? []).flatMap((m) => (m.qr_path ? [m.qr_path] : []));
  const { data: qr } = qrPaths.length ? await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(qrPaths, 60 * 60 * 8) : { data: [] };
  const qrUrl = new Map((qr ?? []).filter((q) => q.path && q.signedUrl).map((q) => [q.path!, q.signedUrl]));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const profile = profileOn(sales.taxProfiles, today);
  return {
    register,
    items: (items ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      sku: i.sku,
      barcode: i.barcode,
      unit: i.unit,
      tracked: i.item_type === "inventory",
      price: i.sales_price ?? "0",
      taxCodeId: i.sales_tax_code_id ?? "",
      imageUrl: i.image_path ? (images.get(i.image_path) ?? null) : null,
      onHand: i.item_type === "inventory" ? (onHand.get(i.id) ?? "0") : null,
    })),
    paymentOptions: [
      { value: "cash", label: "Cash", qrUrl: null as string | null },
      ...(register?.card_account_id ? [{ value: "card", label: "Card", qrUrl: null }] : []),
      ...(methods ?? []).map((m) => ({ value: m.id, label: m.name, qrUrl: m.qr_path ? (qrUrl.get(m.qr_path) ?? null) : null })),
    ],
    customers: sales.customers.map((c) => ({ id: c.id, name: c.display_name })),
    tax: {
      isVat: profile?.isVat ?? false,
      pricesIncludeTax: sales.pricesIncludeTaxDefault,
      percentageTaxRate: profile?.percentageTaxRate ?? null,
      vatCodes: sales.vatCodes.map((c) => ({ id: c.id, rate: c.rate, vat_treatment: c.vat_treatment })),
    },
  };
}
export type TillData = Awaited<ReturnType<typeof getTillData>>;

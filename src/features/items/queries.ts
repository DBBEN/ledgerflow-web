import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";
import { getPurchaseLookups } from "@/features/purchases/lookups";
import { getSalesLookups } from "@/features/sales/lookups";
import { profileOn } from "@/features/sales/tax-context";

export type UnitOption = { code: string; name: string };

// Everything the item form needs.
export async function getItemFormLookups(organizationId: string) {
  const supabase = await createClient();
  const [sales, purchases, { data: incomeAccounts }, { data: standard }, { data: custom }, { data: processes }] = await Promise.all([
    getSalesLookups(organizationId),
    getPurchaseLookups(organizationId),
    supabase
      .from("accounts")
      .select("id, code, name, parent_id, system_key")
      .eq("organization_id", organizationId)
      .eq("account_type", "income")
      .eq("is_active", true)
      .order("code"),
    supabase.from("standard_units").select("code, name").order("sort_order"),
    supabase.from("units_of_measure").select("code, name").eq("organization_id", organizationId).order("code"),
    supabase
      .from("processes")
      .select("id, name, cost_basis, rate::text, unit")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return {
    incomeAccounts: incomeAccounts ?? [],
    defaultSalesAccountId: (incomeAccounts ?? []).find((a) => a.system_key === "sales")?.id ?? "",
    purchaseAccounts: purchases.lineAccounts.map((a) => ({ id: a.id, code: a.code, name: a.name })),
    salesVatCodes: sales.vatCodes.map((c) => ({ id: c.id, description: c.description })),
    purchaseVatCodes: purchases.vatCodes.map((c) => ({ id: c.id, description: c.description })),
    vendors: purchases.vendors.map((v) => ({ id: v.id, name: v.display_name })),
    units: [...(standard ?? []), ...(custom ?? [])] as UnitOption[],
    processes: processes ?? [],
    isVat: profileOn(sales.taxProfiles, today)?.isVat ?? false,
  };
}

export type ItemFormLookups = Awaited<ReturnType<typeof getItemFormLookups>>;

export async function getItem(organizationId: string, itemId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("items")
    .select(
      "id, name, sku, barcode, item_type, unit, image_path, can_sell, can_purchase, can_make, show_in_pos, description, sales_price::text, sales_account_id, sales_tax_code_id, purchase_description, purchase_price::text, purchase_account_id, purchase_tax_code_id, preferred_vendor_id, is_active, item_processes(process_id)",
    )
    .eq("organization_id", organizationId)
    .eq("id", itemId)
    .maybeSingle();
  if (!data) return null;
  const { item_processes, ...item } = data;
  return { ...item, processIds: (item_processes ?? []).map((p) => p.process_id), imageUrl: await itemImageUrl(item.image_path) };
}

// Short-lived link to an item image in the private bucket.
export async function itemImageUrl(path: string | null) {
  if (!path) return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

export async function itemImageUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const supabase = await createClient();
  const { data } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(paths, 60 * 60);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl]));
}

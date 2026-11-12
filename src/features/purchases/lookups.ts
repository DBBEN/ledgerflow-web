import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseRange } from "@/features/sales/lookups";
import { getCurrencyLookups } from "@/features/currencies/queries";
import type { TaxProfilePeriod } from "@/features/sales/tax-context";

// Accounts a purchase line can use (mirrors save_purchase_document's check).
const EXCLUDED_SUBTYPES = new Set([
  "cash", "bank", "e_wallet", "accounts_receivable", "input_tax", "withholding_receivable", "inventory", "accumulated_depreciation",
]);

// Everything the purchase forms need, loaded once per page.
export async function getPurchaseLookups(organizationId: string) {
  const supabase = await createClient();
  const warehousesQuery = supabase
    .from("warehouses")
    .select("id, code, name, is_default")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("name");
  const [vendors, items, accounts, taxCodes, terms, profiles, settings, org, currency, warehouses] = await Promise.all([
    supabase
      .from("contacts")
      .select("id, display_name, email, payment_terms_id, vat_status, entity_type, default_purchase_withholding_code_id, currency_code")
      .eq("organization_id", organizationId)
      .eq("is_vendor", true)
      .eq("is_active", true)
      .order("display_name"),
    supabase
      .from("items")
      .select("id, name, sku, description, purchase_description, unit, purchase_price::text, purchase_account_id, purchase_tax_code_id")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .or("can_purchase.eq.true,can_make.eq.true")
      .order("name"),
    supabase
      .from("accounts")
      .select("id, code, name, account_type, account_subtype, system_key")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("code"),
    supabase
      .from("tax_codes")
      .select("id, kind, code, description, rate::text, direction, vat_treatment, payee_type")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("code"),
    supabase.from("payment_terms").select("id, name, kind, days, is_default").eq("organization_id", organizationId).eq("is_active", true).order("days"),
    supabase
      .from("tax_profiles")
      .select("effective_during::text, registration_type")
      .eq("organization_id", organizationId)
      .is("branch_id", null),
    supabase
      .from("organization_settings")
      .select("withholding_enabled, prices_include_tax_default, ewt_recognition")
      .eq("organization_id", organizationId)
      .single(),
    supabase.from("organizations").select("country_code, tax_jurisdictions(rules)").eq("id", organizationId).single(),
    getCurrencyLookups(organizationId),
    warehousesQuery,
  ]);

  const taxProfiles: TaxProfilePeriod[] = (profiles.data ?? []).map((p) => ({
    ...parseRange(p.effective_during ?? ""),
    isVat: p.registration_type === "vat_registered",
    percentageTaxRate: null,
  }));
  const all = accounts.data ?? [];
  const codes = taxCodes.data ?? [];
  const rules = (org.data?.tax_jurisdictions as { rules: Record<string, unknown> } | null)?.rules ?? {};

  return {
    warehouses: warehouses.data ?? [],
    vendors: vendors.data ?? [],
    // Purchase documents describe items with their purchase description.
    items: (items.data ?? []).map(({ purchase_description, ...i }) => ({ ...i, description: purchase_description ?? i.description })),
    lineAccounts: all.filter(
      (a) => (a.account_type === "expense" || a.account_type === "asset") && !EXCLUDED_SUBTYPES.has(a.account_subtype) && a.system_key !== "undeposited_funds",
    ),
    defaultExpenseAccountId: all.find((a) => a.system_key === "uncategorized_expense")?.id ?? null,
    vatCodes: codes.filter((c) => c.kind === "vat" && c.direction !== "sales"),
    withholdingCodes: codes.filter((c) => c.kind === "withholding"),
    paymentTerms: terms.data ?? [],
    taxProfiles,
    withholdingEnabled: settings.data?.withholding_enabled ?? false,
    ewtOnPayment: settings.data?.ewt_recognition === "on_payment",
    pricesIncludeTaxDefault: settings.data?.prices_include_tax_default ?? false,
    // Paid from (expenses, vendor payments): money accounts and credit cards.
    paidThroughAccounts: all.filter((a) => ["cash", "bank", "e_wallet", "credit_card"].includes(a.account_subtype)),
    // Received into (vendor refunds).
    cashAccounts: all.filter((a) => ["cash", "bank", "e_wallet"].includes(a.account_subtype) || a.system_key === "undeposited_funds"),
    // The supplier VAT rate a non-VAT organization's withholding base excludes (reference data).
    supplierVatRate: typeof rules.default_vat_rate === "string" ? rules.default_vat_rate : null,
    ...currency,
  };
}

export type PurchaseLookups = Awaited<ReturnType<typeof getPurchaseLookups>>;

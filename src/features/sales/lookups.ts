import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getCurrencyLookups } from "@/features/currencies/queries";
import type { TaxProfilePeriod } from "./tax-context";

// "[2026-01-01,2026-07-01)" -> { from, to }
export function parseRange(range: string) {
  const m = range.match(/^\[([^,]*),([^)\]]*)[)\]]$/);
  return { from: m?.[1] ?? "", to: m?.[2] ? m[2] : null };
}

// Everything the sales forms need, loaded once per page.
export async function getSalesLookups(organizationId: string) {
  const supabase = await createClient();
  const warehousesQuery = supabase
    .from("warehouses")
    .select("id, code, name, is_default")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("name");
  const [customers, items, accounts, taxCodes, terms, profiles, settings, cashAccounts, currency, warehouses] = await Promise.all([
    supabase
      .from("contacts")
      .select("id, display_name, email, payment_terms_id, is_withholding_agent, default_sales_withholding_code_id, entity_type, currency_code")
      .eq("organization_id", organizationId)
      .eq("is_customer", true)
      .eq("is_active", true)
      .order("display_name"),
    supabase
      .from("items")
      .select("id, name, sku, description, unit, sales_price::text, sales_account_id, sales_tax_code_id")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .eq("can_sell", true)
      .order("name"),
    supabase
      .from("accounts")
      .select("id, code, name, system_key, account_subtype")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .eq("account_type", "income")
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
      .select("effective_during::text, registration_type, percentage_tax_enabled, percentage_tax_rate::text, percentage_tax_basis")
      .eq("organization_id", organizationId)
      .is("branch_id", null),
    supabase.from("organization_settings").select("withholding_enabled, prices_include_tax_default").eq("organization_id", organizationId).single(),
    supabase
      .from("accounts")
      .select("id, code, name, account_subtype, system_key")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .or("account_subtype.in.(cash,bank,e_wallet),system_key.eq.undeposited_funds")
      .order("code"),
    getCurrencyLookups(organizationId),
    warehousesQuery,
  ]);

  const taxProfiles: TaxProfilePeriod[] = (profiles.data ?? []).map((p) => ({
    ...parseRange(p.effective_during ?? ""),
    isVat: p.registration_type === "vat_registered",
    percentageTaxRate:
      p.registration_type !== "vat_registered" && p.percentage_tax_enabled && p.percentage_tax_basis === "accrual"
        ? p.percentage_tax_rate
        : null,
  }));

  const codes = taxCodes.data ?? [];
  return {
    warehouses: warehouses.data ?? [],
    customers: customers.data ?? [],
    items: items.data ?? [],
    incomeAccounts: accounts.data ?? [],
    defaultSalesAccountId:
      (accounts.data ?? []).find((a) => a.system_key === "service_revenue")?.id ??
      (accounts.data ?? []).find((a) => a.system_key === "sales")?.id ??
      null,
    salesReturnsAccountId: (accounts.data ?? []).find((a) => a.system_key === "sales_returns")?.id ?? null,
    vatCodes: codes.filter((c) => c.kind === "vat" && c.direction !== "purchase"),
    withholdingCodes: codes.filter((c) => c.kind === "withholding"),
    paymentTerms: terms.data ?? [],
    taxProfiles,
    withholdingEnabled: settings.data?.withholding_enabled ?? false,
    pricesIncludeTaxDefault: settings.data?.prices_include_tax_default ?? false,
    cashAccounts: cashAccounts.data ?? [],
    ...currency,
  };
}

export type SalesLookups = Awaited<ReturnType<typeof getSalesLookups>>;


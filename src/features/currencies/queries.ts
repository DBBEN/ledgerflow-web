import "server-only";
import { createClient } from "@/lib/supabase/server";

// What forms need to show amounts in a contact's currency and default its rate.
export async function getCurrencyLookups(organizationId: string) {
  const supabase = await createClient();
  const [org, currencies, rates] = await Promise.all([
    supabase.from("organizations").select("base_currency").eq("id", organizationId).single(),
    supabase.from("currencies").select("code, name, minor_units").order("code"),
    supabase
      .from("exchange_rates")
      .select("currency_code, rate_date, rate::text")
      .eq("organization_id", organizationId)
      .order("rate_date", { ascending: false })
      .limit(1000),
  ]);
  return {
    baseCurrency: org.data?.base_currency ?? "PHP",
    currencies: currencies.data ?? [],
    exchangeRates: rates.data ?? [],
  };
}

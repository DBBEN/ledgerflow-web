"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { numericArg } from "@/lib/supabase/rpc-args";
import { addressToJson, onboardingSchema, percentToFraction } from "./schemas";

export async function createOrganization(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = parseInput(onboardingSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const isVat = v.registrationType === "vat_registered";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: v.name,
    p_slug: v.slug,
    p_books_start_date: v.booksStartDate,
    p_registered_name: v.registeredName,
    p_registration_type: v.registrationType,
    p_fiscal_year_start_month: v.fiscalYearStartMonth,
    p_tin: v.tin,
    p_branch_code: v.branchCode,
    p_business_style: v.businessStyle,
    p_registered_address: addressToJson(v.address),
    p_vat_rate: numericArg(isVat ? percentToFraction(v.vatRate) : null),
    p_percentage_tax_enabled: !isVat && v.percentageTaxEnabled,
    p_percentage_tax_rate: numericArg(!isVat && v.percentageTaxEnabled ? percentToFraction(v.percentageTaxRate) : null),
    p_withholding_enabled: v.withholdingEnabled,
    p_prices_include_tax: isVat && v.pricesIncludeTax,
  });
  if (error) return fail(error);

  revalidatePath("/", "layout");
  // Next: which banks, e-wallets and cash accounts the business uses.
  redirect(`/o/${data.slug}/setup/accounts`);
}

// Remembers the chosen organization so "/" returns to it next time.
export async function switchOrganization(organizationId: string, slug: string) {
  const user = await requireUser();
  const supabase = await createClient();
  await supabase.from("profiles").update({ last_organization_id: organizationId }).eq("id", user.id);
  redirect(`/o/${slug}/dashboard`);
}

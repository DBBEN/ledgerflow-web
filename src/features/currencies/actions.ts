"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { rateSchema } from "./schemas";

// Records the rate for a currency and date, replacing one already there.
export async function saveExchangeRate(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(rateSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("exchange_rates")
    .upsert(
      {
        organization_id: organization.id,
        currency_code: parsed.data.currencyCode,
        rate_date: parsed.data.rateDate,
        rate: parsed.data.rate.replace(/,/g, "") as unknown as number,
      },
      { onConflict: "organization_id,currency_code,rate_date" },
    )
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function deleteExchangeRate(orgSlug: string, rateId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.from("exchange_rates").delete().eq("id", rateId).select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

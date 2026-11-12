"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

const last4 = z.string().trim().regex(/^(\d{4})?$/, "4 digits");
const setupSchema = z.object({
  mainBank: z.object({ name: z.string().trim().max(80), institution: z.string().trim().max(80), last4 }),
  accounts: z
    .array(
      z.object({
        kind: z.enum(["bank", "e_wallet", "cash", "credit_card"]),
        name: z.string().trim().min(1, "Enter a name").max(80),
        institution: z.string().trim().max(80),
        last4,
      }),
    )
    .max(20),
});

export type MoneyAccountsSetup = z.input<typeof setupSchema>;

// Renames the default bank account and adds the others in one call, then opens the dashboard.
export async function setupMoneyAccounts(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(setupSchema, input);
  if (!parsed.ok) return parsed;
  const { mainBank, accounts } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("setup_money_accounts", {
    p_organization_id: organization.id,
    p_main_bank: { name: mainBank.name, institution: mainBank.institution, account_number_last4: mainBank.last4 },
    p_accounts: accounts.map((a) => ({ kind: a.kind, name: a.name, institution: a.institution, account_number_last4: a.last4 })),
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  redirect(`/o/${orgSlug}/dashboard`);
}

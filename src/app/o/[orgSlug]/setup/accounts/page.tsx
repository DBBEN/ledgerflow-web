import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { MoneyAccountsForm } from "@/features/banking/setup/money-accounts-form";

export const metadata: Metadata = { title: "Your accounts" };

// Shown right after creating an organization (and reachable later from Banking): which banks,
// e-wallets and cash accounts the business uses.
export default async function SetupAccountsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "banking.accounts.manage")) notFound();
  const supabase = await createClient();
  const { data: accounts } = await supabase
    .from("accounts")
    .select("name, system_key")
    .eq("organization_id", context.organization.id)
    .eq("is_active", true)
    .or("account_subtype.in.(cash,bank,e_wallet,credit_card),system_key.eq.undeposited_funds")
    .order("code");

  return (
    <>
      <PageHeader title="Where does your money go?" description="Tell us the bank accounts, e-wallets and cash you use, so payments and expenses can be recorded in the right place. You can add more later under Banking." />
      <MoneyAccountsForm orgSlug={orgSlug} existing={(accounts ?? []).filter((a) => a.system_key !== "default_bank").map((a) => a.name)} />
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { TransferForm } from "@/features/banking/components/transfer-form";
import { getBankingLookups } from "@/features/banking/queries";
import { orgToday } from "@/features/reports/params";

export const metadata: Metadata = { title: "New transfer" };

export default async function NewTransferPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  if (!can(context, "banking.transactions.manage")) notFound();
  const { moneyAccounts } = await getBankingLookups(context.organization.id);
  const known = (id?: string) => (id && moneyAccounts.some((a) => a.value === id) ? id : "");

  return (
    <>
      <PageHeader title="New transfer" description="Moves money between two of your accounts. It is posted when saved." />
      <TransferForm
        orgSlug={orgSlug}
        accounts={moneyAccounts}
        defaultValues={{
          documentDate: orgToday(context.organization.timezone),
          fromAccountId: known(sp.from),
          toAccountId: known(sp.to),
          amount: "",
          reference: "",
          notes: "",
        }}
      />
    </>
  );
}

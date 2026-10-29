import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { toDecimal } from "@/lib/money";
import { TransferForm } from "@/features/banking/components/transfer-form";
import { getBankingLookups, getTransfer } from "@/features/banking/queries";

export const metadata: Metadata = { title: "Edit transfer" };

export default async function EditTransferPage({ params }: { params: Promise<{ orgSlug: string; transferId: string }> }) {
  const { orgSlug, transferId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "banking.transactions.manage")) notFound();
  const transfer = await getTransfer(transferId);
  if (!transfer || transfer.organization_id !== context.organization.id || transfer.status === "void") notFound();
  const { moneyAccounts } = await getBankingLookups(context.organization.id);

  return (
    <>
      <PageHeader title={`Edit ${transfer.number}`} description="Saving posts a reversal of the old entry and a new one (ADR-0006)." />
      <TransferForm
        orgSlug={orgSlug}
        transferId={transfer.id}
        accounts={moneyAccounts}
        defaultValues={{
          documentDate: transfer.document_date,
          fromAccountId: transfer.cash_account_id ?? "",
          toAccountId: transfer.transfer_account_id ?? "",
          amount: toDecimal(transfer.total).toFixed(2),
          reference: transfer.reference ?? "",
          notes: transfer.notes ?? "",
        }}
      />
    </>
  );
}

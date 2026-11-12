import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { TransferActions } from "@/features/banking/components/transfer-actions";
import { getTransfer } from "@/features/banking/queries";

export const metadata: Metadata = { title: "Transfer" };

export default async function TransferPage({ params }: { params: Promise<{ orgSlug: string; transferId: string }> }) {
  const { orgSlug, transferId } = await params;
  const context = await getOrgContext(orgSlug);
  const transfer = await getTransfer(transferId);
  if (!transfer || transfer.organization_id !== context.organization.id) notFound();
  const [entries, attachments] = await Promise.all([
    getLedgerEntries(context.organization.id, transferId),
    listAttachments(context.organization.id, transferId),
  ]);
  const currency = context.organization.base_currency;

  return (
    <>
      <Link href={`/o/${orgSlug}/banking/transfers`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Transfers
      </Link>
      <PageHeader
        title={transfer.number ?? "Transfer"}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={transfer.status} />
            <span>{transfer.document_date}</span>
            {transfer.reference ? <span>· {transfer.reference}</span> : null}
          </span>
        }
        actions={
          transfer.status !== "void" && can(context, "banking.transactions.manage") ? <TransferActions orgSlug={orgSlug} transferId={transfer.id} /> : null
        }
      />
      {transfer.status === "void" && transfer.void_reason ? <p className="mb-4 text-sm text-muted-foreground">Void reason: {transfer.void_reason}</p> : null}

      <div className="space-y-6">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 pt-6">
            <Link className="font-medium hover:underline" href={`/o/${orgSlug}/banking/${transfer.cash_account_id}`}>
              {transfer.from?.name}
            </Link>
            <ArrowRightIcon className="size-4 text-muted-foreground" />
            <Link className="font-medium hover:underline" href={`/o/${orgSlug}/banking/${transfer.transfer_account_id}`}>
              {transfer.to?.name}
            </Link>
            <span className="ml-auto text-xl font-semibold">
              <Money value={transfer.total} currency={currency} />
            </span>
          </CardContent>
          {transfer.notes ? <CardContent className="text-sm text-muted-foreground">{transfer.notes}</CardContent> : null}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ledger entries</CardTitle>
          </CardHeader>
          <CardContent>
            <LedgerEntries entries={entries} currency={currency} />
          </CardContent>
        </Card>
        <AttachmentsCard
          orgSlug={orgSlug}
          organizationId={context.organization.id}
          documentId={transferId}
          attachments={attachments}
          canAttach={can(context, "attachments.files.manage")}
        />
      </div>
    </>
  );
}

"use client";

import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import type { Enums } from "@/lib/db.types";
import { toDecimal } from "@/lib/money";
import type { ActionResult } from "@/lib/errors";
import { ApplyCreditDialog } from "@/features/sales/documents/components/apply-credit-dialog";
import { RefundDialog } from "@/features/sales/documents/components/refund-dialog";
import { convertPurchaseOrder, deletePurchaseDraft, postPurchaseDocument, setPurchaseOrderStatus, voidPurchaseDocument } from "../actions";
import { ApprovalActions } from "@/features/approvals/components/approval-actions";

type Doc = {
  id: string;
  type: Enums<"document_type">;
  status: Enums<"document_status">;
  number: string | null;
  label: string;
  contactId: string;
  balance: string;
  documentDate: string;
};

export function PurchaseDocumentActions({
  orgSlug,
  doc,
  base,
  permissions,
  currency,
  cashAccounts,
}: {
  orgSlug: string;
  doc: Doc;
  base: string;
  permissions: { create: boolean; post: boolean; void: boolean; approve: boolean };
  currency: string;
  cashAccounts: { id: string; code: string; name: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const run = (label: string, action: () => Promise<ActionResult | undefined>) =>
    startTransition(async () => {
      const result = await action();
      if (!result) return;
      if (result.ok) toast.success(label);
      else toast.error(result.error);
    });

  const isDraft = doc.status === "draft";
  const isVoid = doc.status === "void";
  const isPo = doc.type === "purchase_order";
  const awaiting = doc.status === "pending_approval";
  const posted = !isDraft && !isVoid && !isPo && !awaiting;
  const hasCredit = doc.type === "vendor_credit" && doc.status === "open" && toDecimal(doc.balance).gt(0);
  const unpaid = doc.type === "bill" && (doc.status === "open" || doc.status === "partially_paid");
  const editable = isPo ? ["draft", "open"].includes(doc.status) && permissions.create : isDraft ? permissions.create : posted && permissions.post;

  return (
    <>
      {isDraft && permissions.post ? (
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await postPurchaseDocument(orgSlug, doc.id);
              if (!result.ok) toast.error(result.error);
              else toast.success(result.data.status === "pending_approval" ? "Sent for approval" : isPo ? "Purchase order issued" : `${doc.label} posted`);
            })
          }
        >
          {isPo ? "Issue" : "Post"}
        </Button>
      ) : null}
      {awaiting ? (
        <ApprovalActions orgSlug={orgSlug} documentId={doc.id} label={doc.label} canApprove={permissions.approve} canWithdraw={permissions.create} />
      ) : null}
      {unpaid && permissions.post ? (
        <Button asChild>
          <Link href={`/o/${orgSlug}/purchases/payments/new?vendor=${doc.contactId}&bill=${doc.id}`}>Record payment</Link>
        </Button>
      ) : null}
      {isPo && ["draft", "open"].includes(doc.status) && permissions.create ? (
        <Button disabled={pending} onClick={() => run("Bill created", () => convertPurchaseOrder(orgSlug, doc.id))}>
          Convert to bill
        </Button>
      ) : null}
      {editable ? (
        <Button variant="outline" asChild>
          <Link href={`${base}/${doc.id}/edit`}>Edit</Link>
        </Button>
      ) : null}
      {isPo && !isDraft ? (
        <Button variant="outline" asChild>
          <a href={`/api/documents/${doc.id}/pdf`} target="_blank" rel="noreferrer">
            PDF
          </a>
        </Button>
      ) : null}
      {isPo && doc.status === "open" && permissions.post ? (
        <Button variant="ghost" disabled={pending} onClick={() => run("Purchase order closed", () => setPurchaseOrderStatus(orgSlug, doc.id, "closed"))}>
          Close
        </Button>
      ) : null}
      {isPo && doc.status === "closed" && permissions.post ? (
        <Button variant="ghost" disabled={pending} onClick={() => run("Purchase order reopened", () => setPurchaseOrderStatus(orgSlug, doc.id, "open"))}>
          Reopen
        </Button>
      ) : null}
      {doc.type === "bill" && posted && permissions.create ? (
        <Button variant="outline" asChild>
          <Link href={`/o/${orgSlug}/purchases/vendor-credits/new?from=${doc.id}`}>Vendor credit</Link>
        </Button>
      ) : null}
      {hasCredit && permissions.post ? (
        <>
          <ApplyCreditDialog orgSlug={orgSlug} sourceId={doc.id} contactId={doc.contactId} available={doc.balance} minDate={doc.documentDate} currency={currency} side="purchases" />
          <RefundDialog orgSlug={orgSlug} sourceId={doc.id} available={doc.balance} minDate={doc.documentDate} currency={currency} cashAccounts={cashAccounts} side="purchases" />
        </>
      ) : null}
      {posted && permissions.void ? (
        <ConfirmButton
          label="Void"
          variant="ghost"
          title={`Void ${doc.number}?`}
          description="A reversing entry is posted on the same date. Payments and credits applied must be removed first."
          confirmLabel="Void"
          destructive
          reasonLabel="Reason (optional)"
          successMessage={`${doc.label} voided`}
          onConfirm={(reason) => voidPurchaseDocument(orgSlug, doc.id, reason)}
        />
      ) : null}
      {isDraft && permissions.create ? (
        <ConfirmButton
          label="Delete"
          variant="ghost"
          title="Delete this draft?"
          description="Drafts have no effect on the books. This can't be undone."
          confirmLabel="Delete draft"
          destructive
          onConfirm={() => deletePurchaseDraft(orgSlug, doc.id, base)}
        />
      ) : null}
    </>
  );
}

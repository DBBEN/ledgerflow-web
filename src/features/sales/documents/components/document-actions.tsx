"use client";

import { useTransition } from "react";
import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import type { Enums } from "@/lib/db.types";
import { formatMoney, toDecimal } from "@/lib/money";
import type { ActionResult } from "@/lib/errors";
import { convertQuote, deleteSalesDraft, markSent, postSalesDocument, setQuoteStatus, voidSalesDocument } from "../actions";
import { ApplyCreditDialog } from "./apply-credit-dialog";
import { RefundDialog } from "./refund-dialog";
import { SendEmailDialog } from "./send-email-dialog";

type Doc = {
  id: string;
  type: Enums<"document_type">;
  status: Enums<"document_status">;
  number: string | null;
  label: string;
  contactId: string;
  contactName: string;
  contactEmail: string | null;
  total: string;
  balance: string;
  documentDate: string;
  dueDate: string | null;
};

export function DocumentActions({
  orgSlug,
  doc,
  base,
  permissions,
  currency,
  sellerName,
  cashAccounts,
}: {
  orgSlug: string;
  doc: Doc;
  base: string;
  permissions: { create: boolean; post: boolean; void: boolean };
  currency: string;
  sellerName: string;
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
  const posted = !isDraft && !isVoid;
  const hasCredit = doc.type === "credit_note" && doc.status === "open" && toDecimal(doc.balance).gt(0);
  const unpaid = doc.type === "invoice" && (doc.status === "open" || doc.status === "partially_paid");
  const editable =
    doc.type === "quote" ? ["draft", "open", "accepted"].includes(doc.status) && permissions.create
    : isDraft ? permissions.create
    : posted && permissions.post;

  return (
    <>
      {isDraft && doc.type !== "quote" && permissions.post ? (
        <Button disabled={pending} onClick={() => run(`${doc.label} posted`, () => postSalesDocument(orgSlug, doc.id))}>
          Post
        </Button>
      ) : null}
      {unpaid && permissions.post ? (
        <Button asChild>
          <Link href={`/o/${orgSlug}/sales/payments/new?customer=${doc.contactId}&invoice=${doc.id}`}>Record payment</Link>
        </Button>
      ) : null}
      {editable ? (
        <Button variant="outline" asChild>
          <Link href={`${base}/${doc.id}/edit`}>Edit</Link>
        </Button>
      ) : null}
      {(posted || doc.type === "quote") && !isVoid && permissions.post ? (
        <SendEmailDialog
          orgSlug={orgSlug}
          documentId={doc.id}
          defaultTo={doc.contactEmail ?? ""}
          defaultSubject={`${doc.label} ${doc.number ?? ""} from ${sellerName}`.replace(/\s+/g, " ")}
          defaultMessage={`Hi ${doc.contactName},\n\nPlease find attached ${doc.label.toLowerCase()} ${doc.number ?? ""} for ${formatMoney(doc.total, currency)}${doc.dueDate ? `, due ${doc.dueDate}` : ""}.\n\nThank you,\n${sellerName}`}
        />
      ) : null}
      <Button variant="outline" asChild>
        <a href={`/api/documents/${doc.id}/pdf`} target="_blank" rel="noreferrer">
          <FileTextIcon />
          PDF
        </a>
      </Button>
      {doc.type === "quote" && isDraft && permissions.post ? (
        <Button variant="outline" disabled={pending} onClick={() => run("Quote marked as sent", () => markSent(orgSlug, doc.id))}>
          Mark as sent
        </Button>
      ) : null}
      {doc.type === "quote" && doc.status === "open" && permissions.post ? (
        <>
          <Button variant="outline" disabled={pending} onClick={() => run("Quote accepted", () => setQuoteStatus(orgSlug, doc.id, "accepted"))}>
            Mark accepted
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => run("Quote declined", () => setQuoteStatus(orgSlug, doc.id, "declined"))}>
            Mark declined
          </Button>
        </>
      ) : null}
      {doc.type === "quote" && ["draft", "open", "accepted"].includes(doc.status) && permissions.create ? (
        <Button disabled={pending} onClick={() => run("Invoice created", () => convertQuote(orgSlug, doc.id))}>
          Convert to invoice
        </Button>
      ) : null}
      {doc.type === "invoice" && posted && permissions.create ? (
        <Button variant="outline" asChild>
          <Link href={`/o/${orgSlug}/sales/credit-notes/new?from=${doc.id}`}>Credit note</Link>
        </Button>
      ) : null}
      {hasCredit && permissions.post ? (
        <>
          <ApplyCreditDialog orgSlug={orgSlug} sourceId={doc.id} contactId={doc.contactId} available={doc.balance} minDate={doc.documentDate} currency={currency} />
          <RefundDialog orgSlug={orgSlug} sourceId={doc.id} available={doc.balance} minDate={doc.documentDate} currency={currency} cashAccounts={cashAccounts} />
        </>
      ) : null}
      {posted && doc.type !== "quote" && permissions.void ? (
        <ConfirmButton
          label="Void"
          variant="ghost"
          title={`Void ${doc.number}?`}
          description="A reversing entry is posted on the same date. Payments and credits applied must be removed first."
          confirmLabel="Void"
          destructive
          reasonLabel="Reason (optional)"
          successMessage={`${doc.label} voided`}
          onConfirm={(reason) => voidSalesDocument(orgSlug, doc.id, reason)}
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
          onConfirm={() => deleteSalesDraft(orgSlug, doc.id, base)}
        />
      ) : null}
    </>
  );
}

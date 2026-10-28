"use client";

import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/shared/money";
import { removeAllocation } from "../actions";
import { segmentFor } from "../kinds";
import type { SalesDocumentDetail } from "../queries";

const TYPE_LABELS: Record<string, string> = {
  customer_payment: "Payment",
  credit_note: "Credit note",
  customer_refund: "Refund",
  invoice: "Invoice",
};

// Payments, credits and refunds settling this document (or settled by it).
export function AllocationList({
  orgSlug,
  documentId,
  allocations,
  currency,
  canRemove,
}: {
  orgSlug: string;
  documentId: string;
  allocations: SalesDocumentDetail["allocations"];
  currency: string;
  canRemove: boolean;
}) {
  const [pending, startTransition] = useTransition();
  if (allocations.length === 0) return <p className="text-sm text-muted-foreground">Nothing applied yet.</p>;

  return (
    <ul className="divide-y text-sm">
      {allocations.map((a) => {
        const other = a.source_document_id === documentId ? a.target : a.source;
        // Applied credits are separate application entries and can be undone here; a payment's own
        // allocations change by editing the payment, refunds by voiding the refund.
        const removable = canRemove && a.target?.document_type === "invoice" && a.journal_entry_id !== a.source?.current_entry_id;
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="w-24 text-muted-foreground">{a.allocation_date}</span>
            <span>
              {TYPE_LABELS[other?.document_type ?? ""] ?? "Document"}{" "}
              {other ? (
                <Link className="font-mono text-xs hover:underline" href={`/o/${orgSlug}/sales/${segmentFor(other.document_type)}/${other.id}`}>
                  {other.number}
                </Link>
              ) : null}
            </span>
            <span className="ml-auto text-right">
              <Money value={a.amount} currency={currency} />
              {a.withholding_amount && a.withholding_amount !== "0.0000" ? (
                <span className="block text-xs text-muted-foreground">
                  incl. <Money value={a.withholding_amount} currency={currency} /> withheld
                </span>
              ) : null}
            </span>
            {removable ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await removeAllocation(orgSlug, a.id);
                    if (result.ok) toast.success("Credit removed from the invoice");
                    else toast.error(result.error);
                  })
                }
              >
                Remove
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

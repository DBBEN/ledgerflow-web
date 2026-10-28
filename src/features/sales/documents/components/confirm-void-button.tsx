"use client";

import { ConfirmButton } from "@/components/shared/confirm-button";
import { voidSalesDocument } from "../actions";

export function ConfirmVoidButton({ orgSlug, documentId, label }: { orgSlug: string; documentId: string; label: string }) {
  return (
    <ConfirmButton
      label="Void"
      variant="ghost"
      title={`Void this ${label}?`}
      description="A reversing entry is posted on the same date and the invoices it settled are reopened."
      confirmLabel="Void"
      destructive
      reasonLabel="Reason (optional)"
      successMessage={`${label[0].toUpperCase()}${label.slice(1)} voided`}
      onConfirm={(reason) => voidSalesDocument(orgSlug, documentId, reason)}
    />
  );
}

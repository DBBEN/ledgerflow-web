"use client";

import { ConfirmButton } from "@/components/shared/confirm-button";
import { voidStockDocument } from "../actions";

export function VoidStockButton({ orgSlug, documentId, label }: { orgSlug: string; documentId: string; label: string }) {
  return (
    <ConfirmButton
      label="Void"
      variant="ghost"
      title={`Void this ${label}?`}
      description="The stock moves back and a reversing entry is posted on the same date."
      confirmLabel="Void"
      destructive
      reasonLabel="Reason (optional)"
      successMessage="Voided"
      onConfirm={(reason) => voidStockDocument(orgSlug, documentId, reason)}
    />
  );
}

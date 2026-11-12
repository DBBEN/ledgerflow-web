"use client";

import { ConfirmButton } from "@/components/shared/confirm-button";
import { deletePaymentMethod } from "../actions";

export function DeletePaymentMethodButton({ orgSlug, methodId, name }: { orgSlug: string; methodId: string; name: string }) {
  return (
    <ConfirmButton
      label="Delete"
      variant="ghost"
      title={`Delete ${name}?`}
      description="Customers stop seeing it. A method that customers already reported payments by can only be turned off."
      confirmLabel="Delete"
      destructive
      successMessage="Payment method deleted"
      onConfirm={() => deletePaymentMethod(orgSlug, methodId)}
    />
  );
}

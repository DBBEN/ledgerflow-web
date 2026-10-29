"use client";

import { ConfirmButton } from "@/components/shared/confirm-button";
import { deleteBudget } from "../actions";

export function DeleteBudgetButton({ orgSlug, budgetId, name }: { orgSlug: string; budgetId: string; name: string }) {
  return (
    <ConfirmButton
      label="Delete"
      variant="ghost"
      title={`Delete ${name}?`}
      description="The budget and its amounts are removed. The books are not affected."
      confirmLabel="Delete budget"
      destructive
      onConfirm={() => deleteBudget(orgSlug, budgetId)}
    />
  );
}

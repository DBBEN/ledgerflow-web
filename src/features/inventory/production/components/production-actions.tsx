"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { completeProductionOrder, deleteProductionDraft } from "../actions";
import { voidStockDocument } from "@/features/inventory/stock/actions";

export function ProductionActions({ orgSlug, documentId, status }: { orgSlug: string; documentId: string; status: string }) {
  const [pending, startTransition] = useTransition();
  if (status === "void") return null;
  if (status === "draft") {
    return (
      <>
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await completeProductionOrder(orgSlug, documentId);
              if (result.ok) toast.success("Production completed");
              else toast.error(result.error);
            })
          }
        >
          {pending ? "Completing…" : "Complete production"}
        </Button>
        <ConfirmButton
          label="Delete"
          variant="ghost"
          title="Delete this planned order?"
          description="Nothing has been posted; the plan is removed."
          confirmLabel="Delete"
          destructive
          successMessage="Planned order deleted"
          onConfirm={() => deleteProductionDraft(orgSlug, documentId)}
        />
      </>
    );
  }
  return (
    <ConfirmButton
      label="Void"
      variant="ghost"
      title="Void this production order?"
      description="The finished goods leave stock, the materials come back and a reversing entry is posted."
      confirmLabel="Void"
      destructive
      reasonLabel="Reason (optional)"
      successMessage="Voided"
      onConfirm={(reason) => voidStockDocument(orgSlug, documentId, reason)}
    />
  );
}

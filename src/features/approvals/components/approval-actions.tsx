"use client";

import { useTransition } from "react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { approveDocument, rejectDocument, withdrawApprovalRequest } from "../actions";

// Buttons on a document waiting for approval: approve or reject for approvers (not their own
// submissions), withdraw for whoever may edit drafts of its kind.
export function ApprovalActions({
  orgSlug,
  documentId,
  label,
  canApprove,
  canWithdraw,
}: {
  orgSlug: string;
  documentId: string;
  label: string;
  canApprove: boolean;
  canWithdraw: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <>
      {canApprove ? (
        <>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await approveDocument(orgSlug, documentId);
                if (result.ok) toast.success(`${label} approved and posted`);
                else toast.error(result.error);
              })
            }
          >
            <CheckIcon />
            Approve
          </Button>
          <ConfirmButton
            label="Reject"
            variant="outline"
            title={`Reject this ${label.toLowerCase()}?`}
            description="It goes back to draft with your reason, for the person who submitted it to fix."
            confirmLabel="Reject"
            destructive
            reasonLabel="Reason"
            successMessage={`${label} rejected`}
            onConfirm={(reason) => rejectDocument(orgSlug, documentId, reason)}
          />
        </>
      ) : null}
      {canWithdraw ? (
        <ConfirmButton
          label="Withdraw"
          variant="ghost"
          title="Withdraw the approval request?"
          description="It goes back to draft so you can change it, then post it again."
          confirmLabel="Withdraw"
          successMessage="Back to draft"
          onConfirm={() => withdrawApprovalRequest(orgSlug, documentId)}
        />
      ) : null}
    </>
  );
}

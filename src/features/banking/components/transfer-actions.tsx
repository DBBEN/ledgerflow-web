"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { voidTransfer } from "../actions";

export function TransferActions({ orgSlug, transferId }: { orgSlug: string; transferId: string }) {
  return (
    <>
      <Button variant="outline" asChild>
        <Link href={`/o/${orgSlug}/banking/transfers/${transferId}/edit`}>Edit</Link>
      </Button>
      <ConfirmButton
        label="Void"
        title="Void this transfer?"
        description="A reversing entry is posted; the transfer stays on record as void."
        confirmLabel="Void transfer"
        destructive
        reasonLabel="Reason (optional)"
        successMessage="Transfer voided"
        onConfirm={(reason) => voidTransfer(orgSlug, transferId, reason)}
      />
    </>
  );
}

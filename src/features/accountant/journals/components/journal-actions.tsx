"use client";

import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import type { Enums } from "@/lib/db.types";
import { deleteDraftJournal, postJournal, voidJournal } from "../actions";

export function JournalActions({
  orgSlug,
  documentId,
  status,
  editHref,
  listHref,
  permissions,
}: {
  orgSlug: string;
  documentId: string;
  status: Enums<"document_status">;
  editHref: string;
  listHref: string;
  permissions: { create: boolean; post: boolean; void: boolean };
}) {
  const [pending, startTransition] = useTransition();

  if (status === "void") return null;

  return (
    <>
      {status === "draft" && permissions.post ? (
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await postJournal(orgSlug, documentId);
              if (result.ok) toast.success("Journal posted");
              else toast.error(result.error);
            })
          }
        >
          {pending ? "Posting…" : "Post"}
        </Button>
      ) : null}
      {(status === "draft" && permissions.create) || (status === "posted" && permissions.post) ? (
        <Button variant="outline" asChild>
          <Link href={editHref}>Edit</Link>
        </Button>
      ) : null}
      {status === "posted" && permissions.void ? (
        <ConfirmButton
          label="Void"
          title="Void this journal?"
          description="A reversing entry is posted on the same date. The journal keeps its number and stays visible as void."
          confirmLabel="Void journal"
          destructive
          reasonLabel="Reason (optional)"
          successMessage="Journal voided"
          onConfirm={(reason) => voidJournal(orgSlug, documentId, reason)}
        />
      ) : null}
      {status === "draft" && permissions.create ? (
        <ConfirmButton
          label="Delete"
          variant="ghost"
          title="Delete this draft?"
          description="Drafts have no effect on the ledger. This can't be undone."
          confirmLabel="Delete draft"
          destructive
          onConfirm={() => deleteDraftJournal(orgSlug, documentId, listHref)}
        />
      ) : null}
    </>
  );
}

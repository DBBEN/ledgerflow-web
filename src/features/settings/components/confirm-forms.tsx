"use client";

import { ConfirmButton } from "@/components/shared/confirm-button";
import { removeMember, revokeInvitation } from "../actions";

// Server pages can't pass functions to client components, so this picks the Server Action
// by kind.
export function ConfirmButtonForm({
  kind,
  orgSlug,
  id,
  label,
  title,
  description,
}: {
  kind: "remove-member" | "revoke-invitation";
  orgSlug: string;
  id: string;
  label: string;
  title: string;
  description: string;
}) {
  return (
    <ConfirmButton
      label={label}
      variant="ghost"
      title={title}
      description={description}
      confirmLabel={label}
      destructive
      successMessage={kind === "remove-member" ? "Member removed" : "Invitation revoked"}
      onConfirm={() => (kind === "remove-member" ? removeMember(orgSlug, id) : revokeInvitation(orgSlug, id))}
    />
  );
}

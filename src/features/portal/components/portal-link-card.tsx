"use client";

import { useState, useTransition } from "react";
import { CopyIcon, LinkIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { createPortalLink, revokePortalLink } from "../link-actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });

// The customer's portal link: create (shown once to copy), replace or revoke.
export function PortalLinkCard({
  orgSlug,
  contactId,
  active,
  canManage,
}: {
  orgSlug: string;
  contactId: string;
  active: { created_at: string; last_viewed_at: string | null } | null;
  canManage: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const create = () =>
    startTransition(async () => {
      const result = await createPortalLink(orgSlug, contactId);
      if (result.ok) setUrl(result.data.url);
      else toast.error(result.error);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Customer portal</CardTitle>
        <CardDescription>A private link where the customer sees their invoices, downloads PDFs and pays online.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {url ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input readOnly value={url} aria-label="Portal link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copy link"
                onClick={() => {
                  void navigator.clipboard?.writeText(url);
                  toast.success("Link copied");
                }}
              >
                <CopyIcon />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Copy it now: for security it isn&apos;t shown again. Anyone with the link sees this customer&apos;s invoices.</p>
          </div>
        ) : active ? (
          <p className="text-muted-foreground">
            Link created {when(active.created_at)} · {active.last_viewed_at ? `last opened ${when(active.last_viewed_at)}` : "not opened yet"}
          </p>
        ) : (
          <p className="text-muted-foreground">No link yet.</p>
        )}
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={create}>
              <LinkIcon />
              {active || url ? "New link" : "Create link"}
            </Button>
            {active || url ? (
              <ConfirmButton
                label="Turn off"
                variant="ghost"
                title="Turn off the portal link?"
                description="The link stops working. You can create a new one later."
                confirmLabel="Turn off"
                destructive
                successMessage="Portal link turned off"
                onConfirm={async () => {
                  const result = await revokePortalLink(orgSlug, contactId);
                  if (result.ok) setUrl(null);
                  return result;
                }}
              />
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

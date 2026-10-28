"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setContactActive } from "../actions";

export function ContactActiveButton({ orgSlug, contactId, active }: { orgSlug: string; contactId: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setContactActive(orgSlug, contactId, !active);
          if (result.ok) toast.success(active ? "Customer archived" : "Customer restored");
          else toast.error(result.error);
        })
      }
    >
      {active ? "Archive" : "Restore"}
    </Button>
  );
}

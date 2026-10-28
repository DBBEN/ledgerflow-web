"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setItemActive } from "../actions";

export function ItemActiveToggle({ orgSlug, itemId, active }: { orgSlug: string; itemId: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setItemActive(orgSlug, itemId, !active);
          if (result.ok) toast.success(active ? "Item archived" : "Item restored");
          else toast.error(result.error);
        })
      }
    >
      {active ? "Archive" : "Restore"}
    </Button>
  );
}

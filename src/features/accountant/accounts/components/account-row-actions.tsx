"use client";

import { useTransition } from "react";
import { MoreHorizontalIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setAccountActive } from "../actions";
import type { AccountRow } from "../queries";
import { AccountDialog } from "./account-dialog";

export function AccountRowActions({ orgSlug, account, accounts }: { orgSlug: string; account: AccountRow; accounts: AccountRow[] }) {
  const [pending, startTransition] = useTransition();

  const toggle = () =>
    startTransition(async () => {
      const result = await setAccountActive(orgSlug, account.id, !account.isActive);
      if (result.ok) toast.success(account.isActive ? "Account archived" : "Account restored");
      else toast.error(result.error);
    });

  return (
    <div className="flex justify-end gap-1">
      <AccountDialog
        orgSlug={orgSlug}
        accounts={accounts}
        account={account}
        trigger={
          <Button variant="ghost" size="sm">
            Edit
          </Button>
        }
      />
      {account.systemKey ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${account.name}`} disabled={pending}>
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={toggle}>{account.isActive ? "Archive" : "Restore"}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

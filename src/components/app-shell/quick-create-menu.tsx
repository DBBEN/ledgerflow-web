"use client";

import { Fragment } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { QuickCreateEntry } from "./quick-create";

export function QuickCreateMenu({ orgSlug, groups }: { orgSlug: string; groups: { group: string; entries: QuickCreateEntry[] }[] }) {
  if (groups.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" aria-label="New">
          <PlusIcon />
          <span className="hidden sm:inline">New</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] w-60 overflow-y-auto">
        {groups.map((g, i) => (
          <Fragment key={g.group}>
            {i > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">{g.group}</DropdownMenuLabel>
              {g.entries.map((e) => (
                <DropdownMenuItem key={e.href} asChild>
                  <Link href={`/o/${orgSlug}${e.href}`}>{e.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

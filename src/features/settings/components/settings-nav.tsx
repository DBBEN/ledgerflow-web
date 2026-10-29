"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsNav({ orgSlug, items }: { orgSlug: string; items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex shrink-0 gap-1 overflow-x-auto md:w-48 md:flex-col">
      {items.map((item) => {
        const href = `/o/${orgSlug}/settings/${item.href}`;
        const active = pathname.startsWith(href);
        return (
          <Link
            key={item.href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm whitespace-nowrap hover:bg-muted", active && "bg-primary/10 font-medium text-primary hover:bg-primary/10")}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

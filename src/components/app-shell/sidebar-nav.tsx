"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { navFor } from "./nav";

export function SidebarNav({ orgSlug, permissions, onNavigate }: { orgSlug: string; permissions: readonly string[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const base = `/o/${orgSlug}`;
  const isActive = (href: string) => {
    const full = base + href;
    const section = full.split("/").slice(0, 4).join("/");
    if (href.startsWith("/settings")) return pathname.startsWith(section);
    // "All reports" and banking "Accounts" are parents of sibling pages; highlight them on
    // their own pages only (an account page is still under Accounts).
    if (href === "/reports") return pathname === full;
    if (href === "/banking") return pathname === full || (pathname.startsWith(`${full}/`) && !/\/banking\/(transfers|rules)(\/|$)/.test(pathname));
    return pathname === full || pathname.startsWith(`${full}/`);
  };

  return (
    <nav className="flex flex-col gap-1 text-sm" aria-label="Main">
      {navFor(permissions).map((item) => {
        const Icon = item.icon;
        if (item.comingIn) {
          return (
            <div key={item.label} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground/70" title={`Coming in ${item.comingIn}`}>
              <Icon className="size-4" />
              <span className="flex-1">{item.label}</span>
              <Badge variant="outline" className="text-[10px] font-normal">
                {item.comingIn}
              </Badge>
            </div>
          );
        }
        if (item.children) {
          return (
            <div key={item.label} className="mt-2">
              <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <Icon className="size-4" />
                {item.label}
              </div>
              <div className="ml-4 flex flex-col gap-0.5 border-l pl-2">
                {item.children.map((child) => (
                  <Link
                    key={child.href}
                    href={base + child.href}
                    onClick={onNavigate}
                    aria-current={isActive(child.href) ? "page" : undefined}
                    className={cn(
                      "rounded-md px-2 py-1.5 hover:bg-muted",
                      isActive(child.href) && "bg-primary/10 font-medium text-primary hover:bg-primary/10",
                    )}
                  >
                    {child.label}
                  </Link>
                ))}
              </div>
            </div>
          );
        }
        return (
          <Link
            key={item.label}
            href={base + item.href!}
            onClick={onNavigate}
            aria-current={isActive(item.href!) ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted",
              isActive(item.href!) && "bg-primary/10 font-medium text-primary hover:bg-primary/10",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

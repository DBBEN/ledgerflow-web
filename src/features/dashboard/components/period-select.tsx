"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Per-card time range kept in the URL (e.g. ?cf=6), so each card can change on its own and the
// view can be shared or reloaded.
export function PeriodSelect({ param, value, label }: { param: string; value: number; label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <Select
      value={String(value)}
      onValueChange={(v) => {
        const next = new URLSearchParams(searchParams.toString());
        next.set(param, v);
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      }}
    >
      <SelectTrigger size="sm" className="h-7 w-auto gap-1 text-xs" aria-label={`${label} period`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {[3, 6, 12].map((m) => (
          <SelectItem key={m} value={String(m)}>
            Last {m} months
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

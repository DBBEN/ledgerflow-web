"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Accrual or cash basis for a card, kept in the URL like PeriodSelect.
export function BasisSelect({ param, value, label }: { param: string; value: "accrual" | "cash"; label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const next = new URLSearchParams(searchParams.toString());
        if (v === "cash") next.set(param, "cash");
        else next.delete(param);
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      }}
    >
      <SelectTrigger size="sm" className="h-7 w-auto gap-1 text-xs" aria-label={`${label} basis`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="accrual">Accrual</SelectItem>
        <SelectItem value="cash">Cash</SelectItem>
      </SelectContent>
    </Select>
  );
}

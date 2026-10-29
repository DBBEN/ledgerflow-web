"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox, type ComboboxOption } from "@/components/shared/combobox";
import type { ReportFilter } from "../catalog";
import { RANGE_PRESETS, type RangePreset } from "../periods";
import { paramsQuery, type ReportParams } from "../params";

// Filters live in the URL so every view of a report can be linked, exported and reloaded.
export function ReportFilters({
  filters,
  params,
  groups,
  accounts,
  budgets,
}: {
  filters: ReportFilter[];
  params: ReportParams;
  groups?: readonly { key: string; label: string }[];
  accounts?: ComboboxOption[];
  budgets?: { value: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(params.range.from);
  const [to, setTo] = useState(params.range.to);
  const [asOf, setAsOf] = useState(params.asOf);

  const go = (overrides: Record<string, string | null>) =>
    startTransition(() => router.push(`${pathname}?${paramsQuery(params, overrides)}`));

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3" aria-busy={pending}>
      {filters.includes("range") ? (
        <>
          <div className="grid gap-1">
            <Label htmlFor="report-preset" className="text-xs text-muted-foreground">
              Period
            </Label>
            <Select
              value={params.preset}
              onValueChange={(value: RangePreset) =>
                value === "custom" ? go({ preset: "custom", from, to }) : go({ preset: value, from: null, to: null })
              }
            >
              <SelectTrigger id="report-preset" className="w-48">
                <SelectValue>{RANGE_PRESETS.find((r) => r.key === params.preset)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {RANGE_PRESETS.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (from && to && from <= to) go({ preset: "custom", from, to });
            }}
          >
            <div className="grid gap-1">
              <Label htmlFor="report-from" className="text-xs text-muted-foreground">
                From
              </Label>
              <Input id="report-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="report-to" className="text-xs text-muted-foreground">
                To
              </Label>
              <Input id="report-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
            <Button type="submit" variant="outline" disabled={!from || !to || from > to}>
              Apply
            </Button>
          </form>
        </>
      ) : null}

      {filters.includes("as_of") ? (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (asOf) go({ as_of: asOf });
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="report-as-of" className="text-xs text-muted-foreground">
              As of
            </Label>
            <Input id="report-as-of" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="w-40" />
          </div>
          <Button type="submit" variant="outline" disabled={!asOf}>
            Apply
          </Button>
        </form>
      ) : null}

      {filters.includes("group") && groups ? (
        <div className="grid gap-1">
          <Label htmlFor="report-group" className="text-xs text-muted-foreground">
            Show
          </Label>
          <Select value={params.group} onValueChange={(value) => go({ group: value })}>
            <SelectTrigger id="report-group" className="w-40">
              <SelectValue>{groups.find((g) => g.key === params.group)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {groups.map((g) => (
                <SelectItem key={g.key} value={g.key}>
                  {g.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {filters.includes("basis") ? (
        <div className="grid gap-1">
          <Label htmlFor="report-basis" className="text-xs text-muted-foreground">
            Basis
          </Label>
          <Select value={params.basis} onValueChange={(value) => go({ basis: value === "cash" ? "cash" : null })}>
            <SelectTrigger id="report-basis" className="w-32">
              <SelectValue>{params.basis === "cash" ? "Cash" : "Accrual"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="accrual">Accrual</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {filters.includes("account") && accounts ? (
        <div className="grid gap-1">
          <span className="text-xs text-muted-foreground">Account</span>
          <Combobox
            value={params.accountId}
            onChange={(value) => go({ account: value })}
            options={accounts}
            placeholder="Choose an account…"
            ariaLabel="Account"
            className="w-72"
          />
        </div>
      ) : null}

      {filters.includes("budget") && budgets ? (
        <div className="grid gap-1">
          <Label htmlFor="report-budget" className="text-xs text-muted-foreground">
            Budget
          </Label>
          <Select value={params.budgetId ?? ""} onValueChange={(value) => go({ budget: value })}>
            <SelectTrigger id="report-budget" className="w-64">
              <SelectValue placeholder={budgets.length ? "Choose a budget" : "No budgets yet"} />
            </SelectTrigger>
            <SelectContent>
              {budgets.map((b) => (
                <SelectItem key={b.value} value={b.value}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {filters.includes("compare") && params.group !== "month" ? (
        <label className="flex h-9 items-center gap-2 text-sm">
          <Checkbox checked={params.compare} onCheckedChange={(checked) => go({ compare: checked === true ? "1" : null })} />
          Compare with a year earlier
        </label>
      ) : null}
    </div>
  );
}

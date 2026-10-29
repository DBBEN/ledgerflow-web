"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, sum } from "@/lib/money";
import { cn } from "@/lib/utils";
import { saveBudget } from "../actions";
import { fiscalMonths, isAmount, monthLabel, rowTotal, type BudgetGrid } from "../grid";

type Account = { id: string; code: string; name: string; account_type: string };

// Accounts down, months across. Amounts are typed as text and saved whole.
export function BudgetEditor({
  orgSlug,
  budgetId,
  name: initialName,
  notes: initialNotes,
  fiscalYearStart,
  accounts,
  initialGrid,
  currency,
  canEdit,
}: {
  orgSlug: string;
  budgetId: string;
  name: string;
  notes: string;
  fiscalYearStart: string;
  accounts: Account[];
  initialGrid: BudgetGrid;
  currency: string;
  canEdit: boolean;
}) {
  const months = fiscalMonths(fiscalYearStart);
  const [name, setName] = useState(initialName);
  const [notes, setNotes] = useState(initialNotes);
  const [grid, setGrid] = useState<BudgetGrid>(initialGrid);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const row = (id: string) => grid[id] ?? Array(12).fill("");
  const invalid = Object.values(grid).some((r) => r.some((v) => !isAmount(v)));

  const setCell = (id: string, i: number, value: string) =>
    setGrid((g) => {
      const next = [...(g[id] ?? Array(12).fill(""))];
      next[i] = value;
      return { ...g, [id]: next };
    });
  const fillRow = (id: string) => setGrid((g) => ({ ...g, [id]: Array(12).fill(row(id)[0] ?? "") }));

  const sections = useMemo(
    () => [
      { type: "income", label: "Income", accounts: accounts.filter((a) => a.account_type === "income") },
      { type: "expense", label: "Expenses", accounts: accounts.filter((a) => a.account_type === "expense") },
    ],
    [accounts],
  );
  const columnTotal = (type: string, i: number) => sum(sections.find((s) => s.type === type)!.accounts.map((a) => (isAmount(row(a.id)[i]) ? row(a.id)[i] || "0" : "0")));
  const sectionTotal = (type: string) => sum(months.map((_, i) => columnTotal(type, i)));

  return (
    <div className="space-y-4">
      <FormError message={error} />
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Name</span>
          <Input value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Notes</span>
          <Textarea rows={1} value={notes} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[1400px] table-fixed text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="sticky left-0 w-64 bg-muted/50 px-2 py-2 text-left font-medium">Account</th>
              {months.map((m) => (
                <th key={m} className="w-24 px-1 py-2 text-right font-medium">
                  {monthLabel(m)}
                </th>
              ))}
              <th className="w-28 px-2 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {sections.map((section) => (
              <Fragment key={section.type}>
                <tr className="border-t bg-muted/20">
                  <td colSpan={14} className="px-2 py-1.5 font-medium">
                    {section.label}
                  </td>
                </tr>
                {section.accounts.map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="sticky left-0 bg-background px-2 py-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate" title={`${a.code} ${a.name}`}>
                          <span className="text-muted-foreground">{a.code}</span> {a.name}
                        </span>
                        {canEdit ? (
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Use ${a.name}'s first month for every month`} title="Same amount every month" onClick={() => fillRow(a.id)}>
                            <CopyIcon />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                    {months.map((m, i) => (
                      <td key={m} className="px-0.5 py-0.5">
                        <Input
                          className={cn("h-8 px-1.5 text-right tabular-nums", !isAmount(row(a.id)[i]) && "border-destructive")}
                          inputMode="decimal"
                          aria-label={`${a.name}, ${monthLabel(m)}`}
                          disabled={!canEdit}
                          value={row(a.id)[i]}
                          onChange={(e) => setCell(a.id, i, e.target.value)}
                        />
                      </td>
                    ))}
                    <td className="px-2 py-1 text-right tabular-nums">{formatMoney(rowTotal(row(a.id)), currency, { symbol: false })}</td>
                  </tr>
                ))}
                <tr className="border-t font-medium">
                  <td className="sticky left-0 bg-background px-2 py-1.5">Total {section.label.toLowerCase()}</td>
                  {months.map((m, i) => (
                    <td key={m} className="px-1.5 py-1.5 text-right tabular-nums">
                      {formatMoney(columnTotal(section.type, i), currency, { symbol: false })}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-right tabular-nums" data-testid={`total-${section.type}`}>
                    {formatMoney(sectionTotal(section.type), currency, { symbol: false })}
                  </td>
                </tr>
              </Fragment>
            ))}
            <tr className="border-t-2 font-semibold">
              <td className="sticky left-0 bg-background px-2 py-2">Net profit</td>
              {months.map((m, i) => (
                <td key={m} className="px-1.5 py-2 text-right tabular-nums">
                  {formatMoney(columnTotal("income", i).minus(columnTotal("expense", i)), currency, { symbol: false })}
                </td>
              ))}
              <td className="px-2 py-2 text-right tabular-nums" data-testid="total-net">
                {formatMoney(sectionTotal("income").minus(sectionTotal("expense")), currency, { symbol: false })}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {canEdit ? (
        <Button
          disabled={pending || invalid}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await saveBudget(orgSlug, budgetId, { name, notes, fiscalYearStart, grid });
              if (result.ok) toast.success("Budget saved");
              else setError(result.error);
            })
          }
        >
          {pending ? "Saving…" : "Save budget"}
        </Button>
      ) : null}
      {invalid ? <p className="text-sm text-destructive">Amounts are numbers with at most 2 decimals.</p> : null}
    </div>
  );
}

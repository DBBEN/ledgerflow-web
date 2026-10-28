"use client";

import { Controller, useFieldArray, useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { emptyLine, journalTotals, type JournalLineInput } from "../schemas";
import type { PostingAccount } from "../queries";

type LinesForm = { lines: JournalLineInput[] };

// Editable debit/credit lines with running totals. Used by manual journals and opening
// balances (which allow a one-sided total; the difference goes to Opening Balance Equity).
export function LinesEditor<T extends LinesForm>({
  control,
  register,
  errors,
  accounts,
  currency,
  balanceLabel,
}: {
  control: Control<T>;
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
  accounts: PostingAccount[];
  currency: string;
  balanceLabel?: (difference: string) => React.ReactNode;
}) {
  const c = control as unknown as Control<LinesForm>;
  const reg = register as unknown as UseFormRegister<LinesForm>;
  const lineErrors = (errors as FieldErrors<LinesForm>).lines;
  const { fields, append, remove } = useFieldArray({ control: c, name: "lines" });
  const lines = useWatch({ control: c, name: "lines" }) ?? [];
  const totals = journalTotals(lines);
  const difference = totals.debit.minus(totals.credit);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-[38%] px-3 py-2 font-medium">Account</th>
              <th className="px-3 py-2 font-medium">Description</th>
              <th className="w-32 px-3 py-2 text-right font-medium">Debit</th>
              <th className="w-32 px-3 py-2 text-right font-medium">Credit</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {fields.map((field, index) => {
              const err = lineErrors?.[index];
              return (
                <tr key={field.id} className="border-t align-top">
                  <td className="px-2 py-1.5">
                    <Controller
                      control={c}
                      name={`lines.${index}.accountId`}
                      render={({ field: f }) => (
                        <Select value={f.value || undefined} onValueChange={f.onChange}>
                          <SelectTrigger
                            className="w-full"
                            aria-label={`Account for line ${index + 1}`}
                            aria-invalid={!!err?.accountId}
                          >
                            <SelectValue placeholder="Choose an account" />
                          </SelectTrigger>
                          <SelectContent>
                            {accounts.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                <span className="font-mono text-xs text-muted-foreground">{a.code}</span> {a.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {err?.accountId ? <p className="mt-1 text-xs text-destructive">{err.accountId.message}</p> : null}
                  </td>
                  <td className="px-2 py-1.5">
                    <Input aria-label={`Description for line ${index + 1}`} {...reg(`lines.${index}.description`)} />
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      aria-label={`Debit for line ${index + 1}`}
                      inputMode="decimal"
                      className="text-right tabular-nums"
                      aria-invalid={!!err?.debit}
                      {...reg(`lines.${index}.debit`)}
                    />
                    {err?.debit ? <p className="mt-1 text-xs text-destructive">{err.debit.message}</p> : null}
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      aria-label={`Credit for line ${index + 1}`}
                      inputMode="decimal"
                      className="text-right tabular-nums"
                      aria-invalid={!!err?.credit}
                      {...reg(`lines.${index}.credit`)}
                    />
                    {err?.credit ? <p className="mt-1 text-xs text-destructive">{err.credit.message}</p> : null}
                  </td>
                  <td className="px-1 py-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove line ${index + 1}`}
                      onClick={() => remove(index)}
                      disabled={fields.length <= 1}
                    >
                      <Trash2Icon />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t bg-muted/30 font-medium">
            <tr>
              <td className="px-3 py-2" colSpan={2}>
                <Button type="button" variant="outline" size="sm" onClick={() => append(emptyLine())}>
                  <PlusIcon />
                  Add line
                </Button>
              </td>
              <td className="px-3 py-2 text-right tabular-nums" data-testid="total-debit">
                {formatMoney(totals.debit, currency)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums" data-testid="total-credit">
                {formatMoney(totals.credit, currency)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={cn("text-right text-sm", difference.isZero() ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400")}>
        {balanceLabel
          ? balanceLabel(difference.toFixed(2))
          : difference.isZero()
            ? "Balanced"
            : `Out of balance by ${formatMoney(difference.abs(), currency)}`}
      </p>
      {typeof lineErrors?.message === "string" ? <p className="text-sm text-destructive">{lineErrors.message}</p> : null}
      {typeof lineErrors?.root?.message === "string" ? <p className="text-sm text-destructive">{lineErrors.root.message}</p> : null}
    </div>
  );
}

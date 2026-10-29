"use client";

import { useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, isMoneyString, sum, toDecimal } from "@/lib/money";
import { getOpenBills } from "@/features/purchases/documents/actions";
import { applyCredit, getOpenInvoices } from "../actions";

// Applies a credit's remaining amount (credit note, vendor credit, unapplied payment) to open
// invoices or bills of the same contact.
export function ApplyCreditDialog({
  orgSlug,
  sourceId,
  contactId,
  available,
  minDate,
  currency,
  side = "sales",
}: {
  orgSlug: string;
  sourceId: string;
  contactId: string;
  available: string;
  minDate: string;
  currency: string;
  side?: "sales" | "purchases";
}) {
  const targets = side === "sales" ? "invoices" : "bills";
  const [open, setOpen] = useState(false);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [date, setDate] = useState(() => {
    const today = new Date().toISOString().slice(0, 10);
    return today < minDate ? minDate : today;
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const invoices = useQuery({
    queryKey: ["open-targets", side, orgSlug, contactId],
    queryFn: () => (side === "sales" ? getOpenInvoices(orgSlug, contactId) : getOpenBills(orgSlug, contactId)),
    enabled: open,
  });
  const entered = Object.values(amounts).filter((a) => isMoneyString(a || "0", 2));
  const total = sum(entered);
  const remaining = toDecimal(available).minus(total);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Apply to {targets}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Apply credit</DialogTitle>
          <DialogDescription>{formatMoney(available, currency)} available. Each application is posted as its own entry.</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <Field className="max-w-48">
          <FieldLabel htmlFor="apply-date">Date applied</FieldLabel>
          <Input id="apply-date" type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {invoices.isLoading ? <p className="text-sm text-muted-foreground">Loading {targets}…</p> : null}
        {invoices.data?.length === 0 ? <p className="text-sm text-muted-foreground">There are no open {targets}.</p> : null}
        {invoices.data?.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1">{side === "sales" ? "Invoice" : "Bill"}</th>
                <th className="py-1 text-right">Balance</th>
                <th className="w-36 py-1 text-right">Apply</th>
              </tr>
            </thead>
            <tbody>
              {invoices.data.map((inv) => (
                <tr key={inv.document_id} className="border-t">
                  <td className="py-1.5">
                    <span className="font-mono text-xs">{inv.number}</span> <span className="text-muted-foreground">{inv.document_date}</span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{formatMoney(inv.balance, currency)}</td>
                  <td className="py-1.5">
                    <Input
                      aria-label={`Amount to apply to ${inv.number}`}
                      inputMode="decimal"
                      className="text-right tabular-nums"
                      value={amounts[inv.document_id] ?? ""}
                      onChange={(e) => setAmounts((a) => ({ ...a, [inv.document_id]: e.target.value }))}
                      onFocus={() => {
                        if (amounts[inv.document_id]) return;
                        const left = toDecimal(available).minus(total);
                        const balance = toDecimal(inv.balance);
                        const fill = left.lt(balance) ? left : balance;
                        if (fill.gt(0)) setAmounts((a) => ({ ...a, [inv.document_id]: fill.toFixed(2) }));
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <p className={`text-right text-sm ${remaining.isNegative() ? "text-destructive" : "text-muted-foreground"}`}>
          Credit left after applying: {formatMoney(remaining, currency)}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || total.isZero() || remaining.isNegative()}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const result = await applyCredit(
                  orgSlug,
                  sourceId,
                  Object.entries(amounts).map(([targetDocumentId, amount]) => ({ targetDocumentId, amount })),
                  date,
                  targets,
                );
                if (!result.ok) return setError(result.error);
                toast.success("Credit applied");
                setAmounts({});
                setOpen(false);
              })
            }
          >
            {pending ? "Applying…" : "Apply"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

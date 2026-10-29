"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { formatMoney } from "@/lib/money";
import { refundCredit } from "../actions";

export function RefundDialog({
  orgSlug,
  sourceId,
  available,
  minDate,
  currency,
  cashAccounts,
  side = "sales",
}: {
  orgSlug: string;
  sourceId: string;
  available: string;
  minDate: string;
  currency: string;
  cashAccounts: { id: string; code: string; name: string }[];
  side?: "sales" | "purchases";
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => ({
    documentDate: new Date().toISOString().slice(0, 10) < minDate ? minDate : new Date().toISOString().slice(0, 10),
    cashAccountId: cashAccounts[0]?.id ?? "",
    amount: available,
    reference: "",
    paymentMethod: "",
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Refund</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{side === "sales" ? "Refund credit" : "Record vendor refund"}</DialogTitle>
          <DialogDescription>{formatMoney(available, currency)} can be refunded.</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="refund-date">Date</FieldLabel>
            <Input id="refund-date" type="date" min={minDate} value={values.documentDate} onChange={set("documentDate")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="refund-amount">Amount</FieldLabel>
            <Input id="refund-amount" inputMode="decimal" value={values.amount} onChange={set("amount")} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="refund-account">{side === "sales" ? "Paid from" : "Received into"}</FieldLabel>
          <Select value={values.cashAccountId} onValueChange={(v) => setValues((s) => ({ ...s, cashAccountId: v }))}>
            <SelectTrigger id="refund-account" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {cashAccounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="refund-method">Method</FieldLabel>
            <Input id="refund-method" placeholder="Bank transfer, check" value={values.paymentMethod} onChange={set("paymentMethod")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="refund-reference">Reference</FieldLabel>
            <Input id="refund-reference" value={values.reference} onChange={set("reference")} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const result = await refundCredit(orgSlug, sourceId, values);
                if (!result.ok) return setError(result.error);
                toast.success("Refund recorded");
                setOpen(false);
              })
            }
          >
            {pending ? "Saving…" : "Record refund"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState, useTransition } from "react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { FormError } from "@/components/shared/form-error";
import { formatMoney } from "@/lib/money";
import { confirmPaymentReport, declinePaymentReport } from "../report-actions";

// Confirm (records the payment) or decline a payment a customer reported.
export function ReportReview({
  orgSlug,
  report,
  accounts,
  foreign,
}: {
  orgSlug: string;
  report: { id: string; amount: string; currency: string; paidOn: string; depositAccountId: string | null };
  accounts: { id: string; code: string; name: string }[];
  foreign: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ documentDate: report.paidOn, cashAccountId: report.depositAccountId ?? accounts[0]?.id ?? "", exchangeRate: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap gap-2">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm">
            <CheckIcon />
            Confirm
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm {formatMoney(report.amount, report.currency)}</DialogTitle>
            <DialogDescription>Check it arrived in your account. Confirming records the customer payment against this invoice.</DialogDescription>
          </DialogHeader>
          <FormError message={error} />
          <div className="grid gap-4">
            <Field>
              <FieldLabel htmlFor={`rd-${report.id}`}>Payment date</FieldLabel>
              <Input id={`rd-${report.id}`} type="date" value={values.documentDate} onChange={(e) => setValues((v) => ({ ...v, documentDate: e.target.value }))} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`ra-${report.id}`}>Received in</FieldLabel>
              <Select value={values.cashAccountId || undefined} onValueChange={(v) => setValues((s) => ({ ...s, cashAccountId: v }))}>
                <SelectTrigger id={`ra-${report.id}`} className="w-full">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {foreign ? (
              <Field>
                <FieldLabel htmlFor={`rx-${report.id}`}>Exchange rate</FieldLabel>
                <Input id={`rx-${report.id}`} inputMode="decimal" placeholder="Recorded rate" value={values.exchangeRate} onChange={(e) => setValues((v) => ({ ...v, exchangeRate: e.target.value }))} />
                <FieldDescription>Leave empty to use the rate recorded for the payment date.</FieldDescription>
              </Field>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  const result = await confirmPaymentReport(orgSlug, report.id, values);
                  if (!result.ok) return setError(result.error);
                  toast.success("Payment recorded");
                  setOpen(false);
                })
              }
            >
              {pending ? "Recording…" : "Record payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmButton
        label="Decline"
        variant="ghost"
        title="Decline this reported payment?"
        description="Nothing is recorded; the customer sees the invoice still open."
        confirmLabel="Decline"
        destructive
        reasonLabel="Reason"
        successMessage="Reported payment declined"
        onConfirm={(reason) => declinePaymentReport(orgSlug, report.id, reason)}
      />
    </div>
  );
}

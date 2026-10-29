"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, isMoneyString, toBase, toDecimal } from "@/lib/money";
import { rateOn, type ExchangeRate } from "@/features/currencies/rates";
import { getPayableInvoices, savePayment, type PayableInvoice } from "../actions";
import { PAYMENT_METHODS, paymentSchema, paymentTotals, type PaymentInput, type PaymentValues } from "../schemas";

const NONE = "none";

type Lookups = {
  customers: { id: string; display_name: string; is_withholding_agent: boolean; default_sales_withholding_code_id: string | null; currency_code: string }[];
  cashAccounts: { id: string; code: string; name: string }[];
  withholdingCodes: { id: string; code: string; description: string; rate: string | null }[];
  withholdingEnabled: boolean;
  exchangeRates: ExchangeRate[];
};

// Suggested tax withheld on a full payment of the remaining balance: the invoice's expected
// withholding, pro-rated if part of the invoice was already settled.
function suggestedWithholding(inv: PayableInvoice) {
  const expected = toDecimal(inv.expected_withholding);
  if (expected.isZero() || toDecimal(inv.total).isZero()) return "";
  return expected.times(toDecimal(inv.balance)).div(toDecimal(inv.total)).toDecimalPlaces(2).toFixed(2);
}

export function PaymentForm({
  orgSlug,
  paymentId,
  defaultValues,
  preselectInvoiceId,
  lookups,
  currency,
}: {
  orgSlug: string;
  paymentId?: string;
  defaultValues: PaymentInput;
  preselectInvoiceId?: string;
  lookups: Lookups;
  currency: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<PaymentInput, unknown, PaymentValues>({ resolver: zodResolver(paymentSchema), defaultValues });
  const { errors } = form.formState;
  const allocations = useFieldArray({ control: form.control, name: "allocations" });
  const [contactId, rows, amount, documentDate, exchangeRate] = useWatch({
    control: form.control,
    name: ["contactId", "allocations", "amount", "documentDate", "exchangeRate"],
  });
  const customer = lookups.customers.find((c) => c.id === contactId);
  // A foreign-currency customer pays in their currency, at the rate on the payment date.
  const docCurrency = customer?.currency_code ?? currency;
  const foreign = docCurrency !== currency;
  const recordedRate = foreign ? rateOn(lookups.exchangeRates, docCurrency, documentDate || "", currency) : null;
  const effectiveRate = foreign ? (exchangeRate && isMoneyString(exchangeRate, 10) ? exchangeRate : recordedRate) : "1";
  const showWithholding = lookups.withholdingEnabled;

  const invoices = useQuery({
    queryKey: ["payable-invoices", orgSlug, contactId, paymentId ?? null],
    queryFn: () => getPayableInvoices(orgSlug, contactId, paymentId ?? null),
    enabled: Boolean(contactId),
  });

  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!invoices.data || loadedFor.current === contactId) return;
    loadedFor.current = contactId;
    const defaultCode = customer?.is_withholding_agent ? (customer.default_sales_withholding_code_id ?? "") : "";
    form.setValue(
      "allocations",
      invoices.data.map((inv) => {
        const preselect = inv.document_id === preselectInvoiceId && !inv.applied;
        return {
          targetDocumentId: inv.document_id,
          amount: inv.applied ? toDecimal(inv.applied).toFixed(2) : preselect ? toDecimal(inv.balance).toFixed(2) : "",
          withholdingAmount: inv.withheld && !toDecimal(inv.withheld).isZero() ? toDecimal(inv.withheld).toFixed(2) : preselect && customer?.is_withholding_agent ? suggestedWithholding(inv) : "",
          withholdingCodeId: inv.withholdingCodeId ?? defaultCode,
        };
      }),
    );
  }, [invoices.data, contactId, customer, form, preselectInvoiceId]);

  const totals = paymentTotals(rows ?? []);
  useEffect(() => {
    // Follows the invoices until the user types an amount (or when editing an existing payment).
    if (!paymentId && !form.getFieldState("amount").isDirty) form.setValue("amount", totals.cashApplied.isZero() ? "" : totals.cashApplied.toFixed(2));
  }, [totals.cashApplied, form, paymentId]);
  const unapplied = toDecimal(amount || "0").minus(totals.cashApplied);

  const payInFull = (index: number, inv: PayableInvoice) => {
    form.setValue(`allocations.${index}.amount`, toDecimal(inv.balance).toFixed(2));
    if (showWithholding && customer?.is_withholding_agent) form.setValue(`allocations.${index}.withholdingAmount`, suggestedWithholding(inv));
  };

  const byId = new Map((invoices.data ?? []).map((i) => [i.document_id, i]));

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await savePayment(orgSlug, paymentId ?? null, values);
          if (result && !result.ok) setError(result.error);
        }),
      )}
    >
      <FormError message={error} />
      <FieldGroup className="grid gap-4 md:grid-cols-3">
        <Field data-invalid={!!errors.contactId} className="md:col-span-2">
          <FieldLabel>Customer</FieldLabel>
          <Combobox
            ariaLabel="Customer"
            value={contactId}
            onChange={(v) => {
              form.setValue("contactId", v, { shouldValidate: true });
              form.setValue("allocations", []);
              loadedFor.current = null;
            }}
            disabled={Boolean(paymentId)}
            placeholder="Choose a customer"
            options={lookups.customers.map((c) => ({ value: c.id, label: c.display_name }))}
          />
          <FieldError errors={[errors.contactId]} />
        </Field>
        <Field data-invalid={!!errors.documentDate}>
          <FieldLabel htmlFor="documentDate">Payment date</FieldLabel>
          <Input id="documentDate" type="date" {...form.register("documentDate")} />
          <FieldError errors={[errors.documentDate]} />
        </Field>
        {foreign ? (
          <Field data-invalid={!!errors.exchangeRate}>
            <FieldLabel htmlFor="exchangeRate">Exchange rate (1 {docCurrency} in {currency})</FieldLabel>
            <Input id="exchangeRate" inputMode="decimal" className="tabular-nums" placeholder={recordedRate ?? "Required"} {...form.register("exchangeRate")} />
            <FieldDescription>
              {recordedRate ? `Leave empty to use ${recordedRate}, recorded for this date.` : "No rate is recorded for this date; enter one."}
            </FieldDescription>
            <FieldError errors={[errors.exchangeRate]} />
          </Field>
        ) : null}
        <Field data-invalid={!!errors.cashAccountId}>
          <FieldLabel htmlFor="cashAccountId">Deposit to</FieldLabel>
          <Controller
            control={form.control}
            name="cashAccountId"
            render={({ field }) => (
              <Select value={field.value || undefined} onValueChange={field.onChange}>
                <SelectTrigger id="cashAccountId" className="w-full">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {lookups.cashAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.cashAccountId]} />
        </Field>
        <Field>
          <FieldLabel htmlFor="paymentMethod">Method</FieldLabel>
          <Controller
            control={form.control}
            name="paymentMethod"
            render={({ field }) => (
              <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                <SelectTrigger id="paymentMethod" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not specified</SelectItem>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="reference">Reference</FieldLabel>
          <Input id="reference" placeholder="OR / check / transfer no." {...form.register("reference")} />
        </Field>
      </FieldGroup>

      {contactId ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Invoice</th>
                <th className="px-3 py-2 font-medium">Due</th>
                <th className="px-3 py-2 text-right font-medium">Balance</th>
                <th className="w-36 px-3 py-2 text-right font-medium">Payment</th>
                {showWithholding ? <th className="w-32 px-3 py-2 text-right font-medium">Tax withheld</th> : null}
                {showWithholding ? <th className="w-40 px-3 py-2 font-medium">ATC</th> : null}
              </tr>
            </thead>
            <tbody>
              {invoices.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-muted-foreground">Loading invoices…</td>
                </tr>
              ) : allocations.fields.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-muted-foreground">
                    No open invoices. The whole amount will be kept as a credit for this customer.
                  </td>
                </tr>
              ) : (
                allocations.fields.map((f, i) => {
                  const inv = byId.get(f.targetDocumentId);
                  if (!inv) return null;
                  const err = errors.allocations?.[i];
                  return (
                    <tr key={f.id} className="border-t align-top">
                      <td className="px-3 py-2">
                        <div className="font-mono text-xs">{inv.number}</div>
                        <div className="text-xs text-muted-foreground">{inv.document_date}</div>
                      </td>
                      <td className="px-3 py-2">{inv.due_date}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMoney(inv.balance, docCurrency)}
                        <button type="button" className="block w-full text-right text-xs text-primary hover:underline" onClick={() => payInFull(i, inv)}>
                          Pay in full
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <Input className="text-right tabular-nums" inputMode="decimal" aria-label={`Payment for ${inv.number}`} aria-invalid={!!err?.amount} {...form.register(`allocations.${i}.amount`)} />
                        {err?.amount ? <p className="mt-1 text-xs text-destructive">{err.amount.message}</p> : null}
                      </td>
                      {showWithholding ? (
                        <td className="px-3 py-2">
                          <Input className="text-right tabular-nums" inputMode="decimal" aria-label={`Tax withheld on ${inv.number}`} aria-invalid={!!err?.withholdingAmount} {...form.register(`allocations.${i}.withholdingAmount`)} />
                          {err?.withholdingAmount ? <p className="mt-1 text-xs text-destructive">{err.withholdingAmount.message}</p> : null}
                        </td>
                      ) : null}
                      {showWithholding ? (
                        <td className="px-3 py-2">
                          <Controller
                            control={form.control}
                            name={`allocations.${i}.withholdingCodeId`}
                            render={({ field }) => (
                              <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                                <SelectTrigger className="w-full" aria-label={`ATC for ${inv.number}`} aria-invalid={!!err?.withholdingCodeId}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={NONE}>None</SelectItem>
                                  {lookups.withholdingCodes.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                      {c.code}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          />
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="notes">Notes</FieldLabel>
          <Textarea id="notes" rows={3} {...form.register("notes")} />
        </Field>
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">
          <Field data-invalid={!!errors.amount}>
            <FieldLabel htmlFor="amount">Amount received</FieldLabel>
            <Input
              id="amount"
              inputMode="decimal"
              className="text-right text-base font-semibold tabular-nums"
              {...form.register("amount")}
            />
            <FieldError errors={[errors.amount]} />
          </Field>
          {foreign && effectiveRate ? (
            <p className="text-right text-xs text-muted-foreground" data-testid="base-amount">
              ≈ {formatMoney(toBase(amount || "0", effectiveRate), currency)} at {effectiveRate}
            </p>
          ) : null}
          <div className="flex justify-between">
            <span>Applied to invoices</span>
            <span className="tabular-nums">{formatMoney(totals.applied, docCurrency)}</span>
          </div>
          {!totals.withheld.isZero() ? (
            <div className="flex justify-between text-muted-foreground">
              <span>of which tax withheld (2307)</span>
              <span className="tabular-nums">{formatMoney(totals.withheld, docCurrency)}</span>
            </div>
          ) : null}
          <div className={`flex justify-between ${unapplied.isNegative() ? "text-destructive" : ""}`}>
            <span>{unapplied.isNegative() ? "Short by" : "Kept as customer credit"}</span>
            <span className="tabular-nums" data-testid="unapplied">{formatMoney(unapplied.abs(), docCurrency)}</span>
          </div>
        </div>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : paymentId ? "Save and re-post" : "Record payment"}
      </Button>
    </form>
  );
}

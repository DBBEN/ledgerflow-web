"use client";

import { useMemo, useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, isMoneyString, toBase } from "@/lib/money";
import { rateOn } from "@/features/currencies/rates";
import { calculateLines, type VatTreatment } from "@/lib/tax/calculate";
import type { SalesLookups } from "../../lookups";
import { profileOn } from "../../tax-context";
import { saveSalesDocument } from "../actions";
import { SALES_KINDS, type SalesKindKey } from "../kinds";
import { decimalForInput } from "../form-defaults";
import { PAYMENT_METHODS } from "../../payments/schemas";
import { emptySalesLine, previewInput, salesDocumentSchemaFor, type SalesDocumentInput, type SalesDocumentValues } from "../schemas";

// Documents whose tracked items move stock (sales orders keep the warehouse for the invoice).
const STOCK_TYPES: string[] = ["sales_order", "invoice", "sales_receipt", "credit_note"];

const NONE = "none";

export function SalesDocumentForm({
  orgSlug,
  kindKey,
  documentId,
  isPosted = false,
  isConfirmed = false,
  defaultValues,
  lookups,
  canPost,
  currency,
}: {
  orgSlug: string;
  kindKey: SalesKindKey;
  documentId?: string;
  isPosted?: boolean;
  // A confirmed sales order: saved as it is, nothing posts.
  isConfirmed?: boolean;
  defaultValues: SalesDocumentInput;
  lookups: SalesLookups;
  canPost: boolean;
  currency: string;
}) {
  const kind = SALES_KINDS[kindKey];
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"draft" | "post">("draft");

  const form = useForm<SalesDocumentInput, unknown, SalesDocumentValues>({
    resolver: zodResolver(salesDocumentSchemaFor(kind.type)),
    defaultValues,
  });
  const isReceipt = kind.type === "sales_receipt";
  const { errors } = form.formState;
  const lineArray = useFieldArray({ control: form.control, name: "lines" });
  const [contactId, documentDate, pricesIncludeTax, isOpening, lines, exchangeRate] = useWatch({
    control: form.control,
    name: ["contactId", "documentDate", "pricesIncludeTax", "isOpening", "lines", "exchangeRate"],
  });

  const profile = profileOn(lookups.taxProfiles, documentDate || "");
  const isVat = profile?.isVat ?? false;
  const customer = lookups.customers.find((c) => c.id === contactId);
  // A foreign-currency customer's documents are in their currency, at a rate to the base.
  const docCurrency = customer?.currency_code ?? currency;
  const foreign = docCurrency !== currency;
  const recordedRate = foreign ? rateOn(lookups.exchangeRates, docCurrency, documentDate || "", currency) : null;
  const effectiveRate = foreign ? (exchangeRate && isMoneyString(exchangeRate, 10) ? exchangeRate : recordedRate) : "1";
  // Withholding is expected on invoices (recorded when paid); a receipt is paid on the spot.
  const showWithholding = lookups.withholdingEnabled && kind.type !== "credit_note" && kind.type !== "sales_receipt";
  const defaultVat = lookups.vatCodes.find((c) => c.vat_treatment === "vatable")?.id ?? "";
  const defaultAccount = kind.type === "credit_note" ? (lookups.salesReturnsAccountId ?? lookups.defaultSalesAccountId) : lookups.defaultSalesAccountId;

  const preview = useMemo(
    () =>
      calculateLines(
        previewInput(lines ?? [], {
          isVat,
          pricesIncludeTax,
          percentageTaxRate: profile?.percentageTaxRate ?? null,
          isOpening,
          vatCodes: lookups.vatCodes.map((c) => ({ id: c.id, rate: c.rate, vat_treatment: c.vat_treatment as VatTreatment | null })),
          withholdingCodes: lookups.withholdingCodes,
        }),
      ),
    [lines, isVat, pricesIncludeTax, profile?.percentageTaxRate, isOpening, lookups.vatCodes, lookups.withholdingCodes],
  );

  const newLine = () => ({
    ...emptySalesLine(),
    accountId: defaultAccount ?? "",
    taxCodeId: isVat ? defaultVat : "",
    withholdingCodeId: showWithholding && customer?.is_withholding_agent ? (customer.default_sales_withholding_code_id ?? "") : "",
  });

  const onCustomerChange = (id: string) => {
    form.setValue("contactId", id, { shouldValidate: true });
    const c = lookups.customers.find((x) => x.id === id);
    if (c?.payment_terms_id && !form.getValues("paymentTermsId")) form.setValue("paymentTermsId", c.payment_terms_id);
    if (showWithholding) {
      const code = c?.is_withholding_agent ? (c.default_sales_withholding_code_id ?? "") : "";
      form.getValues("lines").forEach((_, i) => form.setValue(`lines.${i}.withholdingCodeId`, code));
    }
  };

  const onItemChange = (index: number, itemId: string) => {
    const item = lookups.items.find((i) => i.id === itemId);
    form.setValue(`lines.${index}.itemId`, itemId);
    if (!item) return;
    form.setValue(`lines.${index}.description`, item.description || item.name);
    if (item.sales_price) form.setValue(`lines.${index}.unitPrice`, decimalForInput(item.sales_price));
    form.setValue(`lines.${index}.accountId`, kind.type === "credit_note" ? (defaultAccount ?? "") : (item.sales_account_id ?? defaultAccount ?? ""));
    if (isVat) form.setValue(`lines.${index}.taxCodeId`, item.sales_tax_code_id ?? defaultVat);
  };

  const submit = (post: boolean) => {
    setMode(post ? "post" : "draft");
    void form.handleSubmit((values) =>
      startTransition(async () => {
        setError(null);
        const result = await saveSalesDocument(orgSlug, kindKey, documentId ?? null, values, post && !isPosted);
        if (result && !result.ok) setError(result.error);
      }),
    )();
  };

  const t = preview.totals;
  const zero = (v: string) => v === "0.00";

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(isPosted); }} noValidate className="space-y-6">
      <FormError message={error} />

      <FieldGroup className="grid gap-4 md:grid-cols-3">
        <Field data-invalid={!!errors.contactId} className="md:col-span-2">
          <FieldLabel>{isReceipt ? "Customer (optional)" : "Customer"}</FieldLabel>
          <Combobox
            ariaLabel="Customer"
            value={contactId}
            onChange={onCustomerChange}
            invalid={!!errors.contactId}
            placeholder={isReceipt ? "Walk-in customer" : "Choose a customer"}
            options={lookups.customers.map((c) => ({ value: c.id, label: c.display_name, hint: c.email ?? undefined }))}
          />
          <FieldError errors={[errors.contactId]} />
        </Field>
        <Field>
          <FieldLabel htmlFor="reference">Reference</FieldLabel>
          <Input id="reference" placeholder="PO number" {...form.register("reference")} />
        </Field>
        {lookups.warehouses.length > 1 && STOCK_TYPES.includes(kind.type) ? (
          <Field>
            <FieldLabel htmlFor="warehouseId">Ship from</FieldLabel>
            <Controller
              control={form.control}
              name="warehouseId"
              render={({ field }) => (
                <Select value={field.value || lookups.warehouses.find((w) => w.is_default)?.id || ""} onValueChange={field.onChange}>
                  <SelectTrigger id="warehouseId" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {lookups.warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        ) : null}
        <Field data-invalid={!!errors.documentDate}>
          <FieldLabel htmlFor="documentDate">{kind.label} date</FieldLabel>
          <Input id="documentDate" type="date" {...form.register("documentDate")} />
          <FieldError errors={[errors.documentDate]} />
        </Field>
        {kind.type === "invoice" ? (
          <>
            <Field>
              <FieldLabel htmlFor="paymentTermsId">Terms</FieldLabel>
              <Controller
                control={form.control}
                name="paymentTermsId"
                render={({ field }) => (
                  <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                    <SelectTrigger id="paymentTermsId" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Due on the invoice date</SelectItem>
                      {lookups.paymentTerms.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="dueDate">Due date</FieldLabel>
              <Input id="dueDate" type="date" {...form.register("dueDate")} />
              <FieldDescription>Leave empty to use the terms.</FieldDescription>
            </Field>
          </>
        ) : null}
        {isReceipt ? (
          <>
            <Field data-invalid={!!errors.cashAccountId}>
              <FieldLabel>Received into</FieldLabel>
              <Controller
                control={form.control}
                name="cashAccountId"
                render={({ field }) => (
                  <Combobox
                    ariaLabel="Received into"
                    value={field.value}
                    onChange={field.onChange}
                    invalid={!!errors.cashAccountId}
                    placeholder="Cash, bank or e-wallet"
                    options={lookups.cashAccounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
                  />
                )}
              />
              <FieldError errors={[errors.cashAccountId]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="paymentMethod">Paid by</FieldLabel>
              <Controller
                control={form.control}
                name="paymentMethod"
                render={({ field }) => (
                  <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                    <SelectTrigger id="paymentMethod" className="w-full">
                      <SelectValue>{field.value || "Not recorded"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not recorded</SelectItem>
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
          </>
        ) : null}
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
        {kind.type === "quote" ? (
          <Field>
            <FieldLabel htmlFor="expiryDate">Valid until</FieldLabel>
            <Input id="expiryDate" type="date" {...form.register("expiryDate")} />
          </Field>
        ) : null}
        {kind.type === "sales_order" ? (
          <Field>
            <FieldLabel htmlFor="dueDate">Expected shipment date</FieldLabel>
            <Input id="dueDate" type="date" {...form.register("dueDate")} />
          </Field>
        ) : null}
      </FieldGroup>

      <div className="flex flex-wrap gap-6">
        {isVat && !isOpening ? (
          <Controller
            control={form.control}
            name="pricesIncludeTax"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                Rates include VAT
              </label>
            )}
          />
        ) : null}
        {kind.type === "invoice" && !isPosted ? (
          <Controller
            control={form.control}
            name="isOpening"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                Opening balance invoice (unpaid before you started using LedgerFlow)
              </label>
            )}
          />
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[1340px] table-fixed text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-48 px-2 py-2 font-medium">Item</th>
              <th className="w-72 px-2 py-2 font-medium">Description</th>
              <th className="w-20 px-2 py-2 text-right font-medium">Qty</th>
              <th className="w-28 px-2 py-2 text-right font-medium">Rate</th>
              <th className="w-20 px-2 py-2 text-right font-medium">Disc %</th>
              {!isOpening ? <th className="w-44 px-2 py-2 font-medium">Account</th> : null}
              {isVat && !isOpening ? <th className="w-32 px-2 py-2 font-medium">VAT</th> : null}
              {showWithholding && !isOpening ? <th className="w-32 px-2 py-2 font-medium">Withholding</th> : null}
              <th className="w-28 px-2 py-2 text-right font-medium">Amount</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lineArray.fields.map((field, i) => {
              const err = errors.lines?.[i];
              return (
                <tr key={field.id} className="border-t align-top">
                  <td className="px-1.5 py-1.5">
                    <Controller
                      control={form.control}
                      name={`lines.${i}.itemId`}
                      render={({ field: f }) => (
                        <Combobox
                          ariaLabel={`Item for line ${i + 1}`}
                          value={f.value}
                          onChange={(v) => onItemChange(i, v)}
                          placeholder="Item"
                          options={lookups.items.map((it) => ({ value: it.id, label: it.name, hint: it.sku ?? undefined }))}
                        />
                      )}
                    />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <Textarea rows={1} className="min-h-8" aria-label={`Description for line ${i + 1}`} aria-invalid={!!err?.description} {...form.register(`lines.${i}.description`)} />
                    {err?.description ? <p className="mt-1 text-xs text-destructive">{err.description.message}</p> : null}
                  </td>
                  <td className="px-1.5 py-1.5">
                    <Input className="text-right tabular-nums" inputMode="decimal" aria-label={`Quantity for line ${i + 1}`} aria-invalid={!!err?.quantity} {...form.register(`lines.${i}.quantity`)} />
                  </td>
                  <td className="px-1.5 py-1.5">
                    <Input className="text-right tabular-nums" inputMode="decimal" aria-label={`Rate for line ${i + 1}`} aria-invalid={!!err?.unitPrice} {...form.register(`lines.${i}.unitPrice`)} />
                    {err?.unitPrice ? <p className="mt-1 text-xs text-destructive">{err.unitPrice.message}</p> : null}
                  </td>
                  <td className="px-1.5 py-1.5">
                    <Input className="text-right tabular-nums" inputMode="decimal" aria-label={`Discount for line ${i + 1}`} aria-invalid={!!err?.discountPercent} {...form.register(`lines.${i}.discountPercent`)} />
                  </td>
                  {!isOpening ? (
                    <td className="px-1.5 py-1.5">
                      <Controller
                        control={form.control}
                        name={`lines.${i}.accountId`}
                        render={({ field: f }) => (
                          <Select value={f.value ?? ""} onValueChange={f.onChange}>
                            <SelectTrigger className="w-full" aria-label={`Account for line ${i + 1}`}>
                              <SelectValue placeholder="Account" />
                            </SelectTrigger>
                            <SelectContent>
                              {lookups.incomeAccounts.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {a.code} · {a.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </td>
                  ) : null}
                  {isVat && !isOpening ? (
                    <td className="px-1.5 py-1.5">
                      <Controller
                        control={form.control}
                        name={`lines.${i}.taxCodeId`}
                        render={({ field: f }) => (
                          <Select value={f.value ?? ""} onValueChange={f.onChange}>
                            <SelectTrigger className="w-full" aria-label={`VAT for line ${i + 1}`}>
                              <SelectValue placeholder="VAT" />
                            </SelectTrigger>
                            <SelectContent>
                              {lookups.vatCodes.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.description}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </td>
                  ) : null}
                  {showWithholding && !isOpening ? (
                    <td className="px-1.5 py-1.5">
                      <Controller
                        control={form.control}
                        name={`lines.${i}.withholdingCodeId`}
                        render={({ field: f }) => (
                          <Select value={f.value || NONE} onValueChange={(v) => f.onChange(v === NONE ? "" : v)}>
                            <SelectTrigger className="w-full" aria-label={`Withholding for line ${i + 1}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>None</SelectItem>
                              {lookups.withholdingCodes.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.code} · {c.description}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                    </td>
                  ) : null}
                  <td className="px-2 py-2.5 text-right tabular-nums" data-testid={`line-amount-${i}`}>
                    {formatMoney(preview.lines[i]?.line_amount ?? "0", docCurrency, { symbol: false })}
                  </td>
                  <td className="px-1 py-1.5">
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove line ${i + 1}`} onClick={() => lineArray.remove(i)} disabled={lineArray.fields.length <= 1}>
                      <Trash2Icon />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => lineArray.append(newLine())}>
        <PlusIcon />
        Add line
      </Button>
      {typeof errors.lines?.message === "string" ? <p className="text-sm text-destructive">{errors.lines.message}</p> : null}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor="notes">Notes to the customer</FieldLabel>
            <Textarea id="notes" rows={2} {...form.register("notes")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="termsText">Terms and conditions</FieldLabel>
            <Textarea id="termsText" rows={2} {...form.register("termsText")} />
          </Field>
        </div>
        <dl className="space-y-1 rounded-lg border bg-muted/30 p-4 text-sm" aria-label="Totals">
          <Row label={isVat && !isOpening ? "Sales (net of VAT)" : "Subtotal"} value={t.subtotal} currency={docCurrency} />
          {!zero(t.discount_total) ? <Row label="Discount included" value={t.discount_total} currency={docCurrency} muted /> : null}
          {isVat && !isOpening ? (
            <>
              <Row label="VATable sales" value={t.vatable_amount} currency={docCurrency} muted />
              {!zero(t.vat_exempt_amount) ? <Row label="VAT-exempt sales" value={t.vat_exempt_amount} currency={docCurrency} muted /> : null}
              {!zero(t.zero_rated_amount) ? <Row label="Zero-rated sales" value={t.zero_rated_amount} currency={docCurrency} muted /> : null}
              <Row label="VAT" value={t.tax_total} currency={docCurrency} />
            </>
          ) : null}
          <div className="my-2 border-t" />
          <Row label="Total" value={t.total} currency={docCurrency} strong testId="document-total" />
          {foreign && effectiveRate ? (
            <p className="text-right text-xs text-muted-foreground" data-testid="base-total">
              ≈ {formatMoney(toBase(t.total, effectiveRate), currency)} at {effectiveRate}
            </p>
          ) : null}
          {!zero(t.withholding_total) ? (
            <>
              <Row label="Expected withholding (customer's 2307)" value={`-${t.withholding_total}`} currency={docCurrency} muted />
              <p className="pt-1 text-xs text-muted-foreground">Recorded when you receive the payment.</p>
            </>
          ) : null}
          {!zero(t.percentage_tax_total) ? (
            <p className="pt-1 text-xs text-muted-foreground">
              Percentage tax of {formatMoney(t.percentage_tax_total, docCurrency)} is accrued as an expense; it isn&apos;t billed.
            </p>
          ) : null}
        </dl>
      </div>

      {isPosted ? (
        <p className="text-sm text-muted-foreground">
          This {kind.label.toLowerCase()} is posted. Saving reverses the original entry and posts the corrected one.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {isPosted ? (
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save and re-post"}
          </Button>
        ) : kind.type === "quote" || isConfirmed ? (
          <Button type="button" disabled={pending} onClick={() => submit(false)}>
            {pending ? "Saving…" : `Save ${kind.label.toLowerCase()}`}
          </Button>
        ) : (
          <>
            {canPost ? (
              <Button type="button" disabled={pending} onClick={() => submit(true)}>
                {pending && mode === "post" ? "Saving…" : kind.type === "sales_order" ? "Save and confirm" : "Save and post"}
              </Button>
            ) : null}
            <Button type="button" variant="outline" disabled={pending} onClick={() => submit(false)}>
              {pending && mode === "draft" ? "Saving…" : "Save as draft"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function Row({ label, value, currency, muted, strong, testId }: { label: string; value: string; currency: string; muted?: boolean; strong?: boolean; testId?: string }) {
  return (
    <div className={`flex justify-between gap-4 ${muted ? "text-muted-foreground" : ""} ${strong ? "text-base font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums" data-testid={testId}>
        {formatMoney(value, currency)}
      </dd>
    </div>
  );
}

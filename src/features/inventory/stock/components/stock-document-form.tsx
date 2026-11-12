"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { saveStockDocument } from "../actions";
import type { StockFormLookups } from "../queries";
import { emptyStockLine, STOCK_KINDS, stockDocumentSchema, type StockDocumentInput } from "../schemas";

const NONE = "none";

export function StockDocumentForm({
  orgSlug,
  documentId,
  defaultValues,
  lookups,
}: {
  orgSlug: string;
  documentId?: string;
  defaultValues: StockDocumentInput;
  lookups: StockFormLookups;
}) {
  const form = useForm<StockDocumentInput>({ resolver: zodResolver(stockDocumentSchema), defaultValues });
  const { errors } = form.formState;
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const transfer = defaultValues.documentType === "transfer_order";
  const kind = STOCK_KINDS[defaultValues.documentType];
  const [warehouseId, watchedLines] = useWatch({ control: form.control, name: ["warehouseId", "lines"] });
  const onHand = (itemId: string) => (itemId && warehouseId ? (lookups.onHand[`${itemId}:${warehouseId}`] ?? "0") : null);
  const unitOf = (itemId: string) => lookups.items.find((i) => i.id === itemId)?.unit ?? "";
  const warehouseSelect = (name: "warehouseId" | "toWarehouseId", label: string) => (
    <Field data-invalid={!!errors[name]}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <Select value={field.value || undefined} onValueChange={field.onChange}>
            <SelectTrigger id={name} className="w-full">
              <SelectValue placeholder="Choose…" />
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
      <FieldError errors={[errors[name]]} />
    </Field>
  );

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await saveStockDocument(orgSlug, documentId ?? null, values);
          if (result && !result.ok) setError(result.error);
        }),
      )}
    >
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.documentDate}>
                <FieldLabel htmlFor="documentDate">Date</FieldLabel>
                <Input id="documentDate" type="date" {...form.register("documentDate")} />
                <FieldError errors={[errors.documentDate]} />
              </Field>
              {warehouseSelect("warehouseId", transfer ? "From" : "Warehouse")}
              {transfer ? warehouseSelect("toWarehouseId", "To") : null}
              {!transfer ? (
                <Field>
                  <FieldLabel htmlFor="accountId">Adjustment account</FieldLabel>
                  <Controller
                    control={form.control}
                    name="accountId"
                    render={({ field }) => (
                      <Combobox
                        ariaLabel="Adjustment account"
                        value={field.value}
                        onChange={field.onChange}
                        options={lookups.accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))}
                      />
                    )}
                  />
                </Field>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="reference">Reference</FieldLabel>
                <Input id="reference" placeholder={transfer ? "Delivery receipt no." : "Stock count, damage"} {...form.register("reference")} />
              </Field>
              {transfer ? (
                <Field>
                  <FieldLabel htmlFor="vehicleId">Vehicle</FieldLabel>
                  <Controller
                    control={form.control}
                    name="vehicleId"
                    render={({ field }) => (
                      <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                        <SelectTrigger id="vehicleId" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>No vehicle</SelectItem>
                          {lookups.vehicles.map((v) => (
                            <SelectItem key={v.id} value={v.id}>
                              {v.name}
                              {v.plate_number ? ` · ${v.plate_number}` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              ) : null}
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 pt-6">
          {lines.fields.map((line, i) => {
            const itemId = watchedLines?.[i]?.itemId ?? "";
            const direction = watchedLines?.[i]?.direction ?? "out";
            const have = onHand(itemId);
            return (
              <div key={line.id} className="grid items-start gap-2 rounded-md border p-3 sm:grid-cols-[1fr_7rem_8rem_8rem_auto]">
                <div className="grid gap-1">
                  <Controller
                    control={form.control}
                    name={`lines.${i}.itemId`}
                    render={({ field }) => (
                      <Combobox
                        ariaLabel={`Item for line ${i + 1}`}
                        value={field.value}
                        onChange={field.onChange}
                        invalid={!!errors.lines?.[i]?.itemId}
                        placeholder="Choose an item…"
                        options={lookups.items.map((it) => ({ value: it.id, label: it.name, hint: it.sku ?? undefined }))}
                      />
                    )}
                  />
                  {have !== null ? <p className="text-xs text-muted-foreground">On hand: {have} {unitOf(itemId)}</p> : null}
                  <FieldError errors={[errors.lines?.[i]?.itemId]} />
                </div>
                {!transfer ? (
                  <Controller
                    control={form.control}
                    name={`lines.${i}.direction`}
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger aria-label={`In or out for line ${i + 1}`} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="out">Remove</SelectItem>
                          <SelectItem value="in">Add</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                ) : (
                  <span />
                )}
                <div className="grid gap-1">
                  <Input aria-label={`Quantity for line ${i + 1}`} inputMode="decimal" {...form.register(`lines.${i}.quantity`)} />
                  <FieldError errors={[errors.lines?.[i]?.quantity]} />
                </div>
                {!transfer && direction === "in" ? (
                  <div className="grid gap-1">
                    <Input aria-label={`Unit cost for line ${i + 1}`} inputMode="decimal" placeholder="Average cost" {...form.register(`lines.${i}.unitCost`)} />
                    <FieldError errors={[errors.lines?.[i]?.unitCost]} />
                  </div>
                ) : (
                  <span />
                )}
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.fields.length === 1} onClick={() => lines.remove(i)}>
                  <Trash2Icon />
                </Button>
              </div>
            );
          })}
          <Button type="button" variant="outline" size="sm" onClick={() => lines.append(emptyStockLine())}>
            <PlusIcon />
            Add item
          </Button>
          <FieldError errors={[errors.lines?.root ?? (errors.lines as { message?: string } | undefined)]} />
        </CardContent>
      </Card>

      <Field>
        <FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea id="notes" rows={2} {...form.register("notes")} />
      </Field>

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : `Save ${kind.label.toLowerCase()}`}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <Link href={`/o/${orgSlug}/inventory/${kind.segment}`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

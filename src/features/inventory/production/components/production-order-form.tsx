"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { saveProductionOrder } from "../actions";
import type { ProductionLookups } from "../queries";
import { productionOrderSchema, scaleBom, type ProductionOrderInput } from "../schemas";
import { MaterialsAndSteps } from "./materials-and-steps";

export function ProductionOrderForm({
  orgSlug,
  documentId,
  completed,
  defaultValues,
  lookups,
  currency,
}: {
  orgSlug: string;
  documentId?: string;
  completed?: boolean;
  defaultValues: ProductionOrderInput;
  lookups: ProductionLookups;
  currency: string;
}) {
  const form = useForm<ProductionOrderInput>({ resolver: zodResolver(productionOrderSchema), defaultValues });
  const { errors } = form.formState;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [bomId, warehouseId, components, operations] = useWatch({
    control: form.control,
    name: ["bomId", "warehouseId", "components", "operations"],
  });
  const bom = lookups.boms.find((b) => b.id === bomId);
  const fixed = new Set(lookups.processes.filter((p) => p.cost_basis === "fixed").map((p) => p.id));
  // Choosing a BOM or changing the quantity refills the lines from the BOM.
  const refill = (nextBomId: string, quantity: string) => {
    const b = lookups.boms.find((x) => x.id === nextBomId);
    if (!b) return;
    const scaled = scaleBom(b, quantity, fixed);
    form.setValue("components", scaled.components);
    form.setValue("operations", scaled.operations);
  };
  const warehouseSelect = (name: "warehouseId" | "outputWarehouseId", label: string) => (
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
  const submit = (complete: boolean) =>
    form.handleSubmit((values) =>
      startTransition(async () => {
        setError(null);
        const result = await saveProductionOrder(orgSlug, documentId ?? null, values, complete);
        if (result && !result.ok) setError(result.error);
      }),
    );

  return (
    <form noValidate className="space-y-6" onSubmit={(e) => e.preventDefault()}>
      <FormError message={error} />
      <Card>
        <CardContent className="pt-6">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.bomId} className="sm:col-span-2">
                <FieldLabel>BOM</FieldLabel>
                <Controller
                  control={form.control}
                  name="bomId"
                  render={({ field }) => (
                    <Combobox
                      ariaLabel="BOM"
                      value={field.value}
                      onChange={(v) => {
                        field.onChange(v);
                        refill(v, form.getValues("quantity"));
                      }}
                      placeholder="Choose what to make…"
                      options={lookups.boms.map((b) => ({ value: b.id, label: `${b.itemName} — ${b.name}`, hint: `makes ${b.outputQuantity.replace(/\.?0+$/, "")}` }))}
                      emptyText="No BOMs yet."
                    />
                  )}
                />
                <FieldError errors={[errors.bomId]} />
              </Field>
              <Field data-invalid={!!errors.quantity}>
                <FieldLabel htmlFor="quantity">Quantity to make</FieldLabel>
                <Input
                  id="quantity"
                  inputMode="decimal"
                  {...form.register("quantity", { onChange: (e) => refill(form.getValues("bomId"), e.target.value) })}
                />
                <FieldError errors={[errors.quantity]} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field data-invalid={!!errors.documentDate}>
                <FieldLabel htmlFor="documentDate">Date</FieldLabel>
                <Input id="documentDate" type="date" {...form.register("documentDate")} />
                <FieldError errors={[errors.documentDate]} />
              </Field>
              {warehouseSelect("warehouseId", "Materials from")}
              {warehouseSelect("outputWarehouseId", "Finished goods to")}
              <Field>
                <FieldLabel htmlFor="reference">Reference</FieldLabel>
                <Input id="reference" placeholder="Job or customer order" {...form.register("reference")} />
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      {bom ? (
        <MaterialsAndSteps
          lookups={lookups}
          components={components}
          operations={operations}
          onComponents={(v) => form.setValue("components", v, { shouldDirty: true })}
          onOperations={(v) => form.setValue("operations", v, { shouldDirty: true })}
          excludeItemId={bom.itemId}
          warehouseId={warehouseId}
          currency={currency}
          stepsLabel="Process steps (actual hours and units)"
        />
      ) : null}

      <Field>
        <FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea id="notes" rows={2} {...form.register("notes")} />
      </Field>
      <div className="flex flex-wrap gap-2">
        {completed ? (
          <Button type="button" disabled={pending} onClick={submit(true)}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        ) : (
          <>
            <Button type="button" disabled={pending} onClick={submit(true)}>
              {pending ? "Saving…" : "Complete production"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={submit(false)}>
              Save as planned
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" asChild>
          <Link href={`/o/${orgSlug}/inventory/production`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

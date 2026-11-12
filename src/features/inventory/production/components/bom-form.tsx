"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { saveBom } from "../actions";
import type { ProductionLookups } from "../queries";
import { bomSchema, type BomInput } from "../schemas";
import { MaterialsAndSteps } from "./materials-and-steps";

export function BomForm({
  orgSlug,
  bomId,
  defaultValues,
  lookups,
  currency,
}: {
  orgSlug: string;
  bomId?: string;
  defaultValues: BomInput;
  lookups: ProductionLookups;
  currency: string;
}) {
  const form = useForm<BomInput>({ resolver: zodResolver(bomSchema), defaultValues });
  const { errors } = form.formState;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [itemId, components, operations] = useWatch({ control: form.control, name: ["itemId", "components", "operations"] });

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await saveBom(orgSlug, bomId ?? null, values);
          if (result && !result.ok) setError(result.error);
        }),
      )}
    >
      <FormError message={error ?? errors.components?.message ?? errors.components?.root?.message ?? null} />
      <Card>
        <CardContent className="pt-6">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.itemId} className="sm:col-span-2">
                <FieldLabel>Makes</FieldLabel>
                <Controller
                  control={form.control}
                  name="itemId"
                  render={({ field }) => (
                    <Combobox
                      ariaLabel="Item made"
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Choose a made item…"
                      options={lookups.items.filter((i) => i.can_make).map((i) => ({ value: i.id, label: i.name, hint: i.sku ?? undefined }))}
                      emptyText="No made items. Tick “Made” and “Track inventory” on an item."
                    />
                  )}
                />
                <FieldError errors={[errors.itemId]} />
              </Field>
              <Field data-invalid={!!errors.outputQuantity}>
                <FieldLabel htmlFor="outputQuantity">One run makes</FieldLabel>
                <Input id="outputQuantity" inputMode="decimal" {...form.register("outputQuantity")} />
                <FieldError errors={[errors.outputQuantity]} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.name} className="sm:col-span-2">
                <FieldLabel htmlFor="bom-name">BOM name</FieldLabel>
                <Input id="bom-name" placeholder="Standard" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
              <div className="flex items-end gap-4 pb-2">
                <Controller
                  control={form.control}
                  name="isDefault"
                  render={({ field }) => (
                    <div className="flex items-center gap-2">
                      <Checkbox id="isDefault" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
                      <Label htmlFor="isDefault">Default BOM</Label>
                    </div>
                  )}
                />
                {bomId ? (
                  <Controller
                    control={form.control}
                    name="isActive"
                    render={({ field }) => (
                      <div className="flex items-center gap-2">
                        <Checkbox id="isActive" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
                        <Label htmlFor="isActive">Active</Label>
                      </div>
                    )}
                  />
                ) : null}
              </div>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <MaterialsAndSteps
        lookups={lookups}
        components={components}
        operations={operations}
        onComponents={(v) => form.setValue("components", v, { shouldDirty: true })}
        onOperations={(v) => form.setValue("operations", v, { shouldDirty: true })}
        excludeItemId={itemId}
        currency={currency}
        materialsLabel="Materials for one run"
        stepsLabel="Process steps for one run"
      />

      <Field>
        <FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea id="notes" rows={2} {...form.register("notes")} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save BOM"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <Link href={`/o/${orgSlug}/inventory/boms`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

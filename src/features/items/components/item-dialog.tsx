"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { saveItem } from "../actions";
import { ITEM_TYPE_LABELS, itemSchema, type ItemInput } from "../schemas";

const NONE = "none";

export function ItemDialog({
  orgSlug,
  itemId,
  defaultValues,
  incomeAccounts,
  vatCodes,
  isVat,
  trigger,
  defaultOpen = false,
}: {
  orgSlug: string;
  itemId?: string;
  defaultValues: ItemInput;
  incomeAccounts: { id: string; code: string; name: string }[];
  vatCodes: { id: string; code: string; description: string }[];
  isVat: boolean;
  trigger: React.ReactNode;
  // Opened from the header's + New menu.
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<ItemInput>({ resolver: zodResolver(itemSchema), defaultValues });
  const { errors } = form.formState;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{itemId ? "Edit item" : "New item"}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={form.handleSubmit((values) =>
            startTransition(async () => {
              setError(null);
              const result = await saveItem(orgSlug, itemId ?? null, values);
              if (!result.ok) return setError(result.error);
              toast.success(itemId ? "Item updated" : "Item created");
              setOpen(false);
              if (!itemId) form.reset(defaultValues);
            }),
          )}
        >
          <FieldGroup>
            <FormError message={error} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.name} className="sm:col-span-2">
                <FieldLabel htmlFor="item-name">Name</FieldLabel>
                <Input id="item-name" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="sku">SKU</FieldLabel>
                <Input id="sku" {...form.register("sku")} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="itemType">Type</FieldLabel>
                <Controller
                  control={form.control}
                  name="itemType"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="itemType" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ITEM_TYPE_LABELS) as (keyof typeof ITEM_TYPE_LABELS)[]).map((t) => (
                          <SelectItem key={t} value={t}>
                            {ITEM_TYPE_LABELS[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field data-invalid={!!errors.salesPrice}>
                <FieldLabel htmlFor="salesPrice">Selling price</FieldLabel>
                <Input id="salesPrice" inputMode="decimal" {...form.register("salesPrice")} />
                <FieldError errors={[errors.salesPrice]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="unit">Unit</FieldLabel>
                <Input id="unit" placeholder="pc, hr, box" {...form.register("unit")} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="salesAccountId">Income account</FieldLabel>
              <Controller
                control={form.control}
                name="salesAccountId"
                render={({ field }) => (
                  <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                    <SelectTrigger id="salesAccountId" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Default sales account</SelectItem>
                      {incomeAccounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            {isVat ? (
              <Field>
                <FieldLabel htmlFor="salesTaxCodeId">VAT</FieldLabel>
                <Controller
                  control={form.control}
                  name="salesTaxCodeId"
                  render={({ field }) => (
                    <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                      <SelectTrigger id="salesTaxCodeId" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Choose on each document</SelectItem>
                        {vatCodes.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.description}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="item-description">Description on documents</FieldLabel>
              <Textarea id="item-description" rows={2} {...form.register("description")} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

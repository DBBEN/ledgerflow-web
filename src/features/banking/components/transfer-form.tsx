"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox, type ComboboxOption } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { saveTransfer } from "../actions";
import { transferSchema, type TransferInput } from "../schemas";

export function TransferForm({
  orgSlug,
  transferId,
  defaultValues,
  accounts,
}: {
  orgSlug: string;
  transferId?: string;
  defaultValues: TransferInput;
  accounts: ComboboxOption[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<TransferInput>({ resolver: zodResolver(transferSchema), defaultValues });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await saveTransfer(orgSlug, transferId ?? null, values);
      if (result && !result.ok) setError(result.error);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-2xl">
      <FieldGroup>
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.fromAccountId}>
            <FieldLabel>From</FieldLabel>
            <Controller
              control={form.control}
              name="fromAccountId"
              render={({ field }) => (
                <Combobox value={field.value} onChange={field.onChange} options={accounts} ariaLabel="From account" placeholder="Choose an account…" invalid={!!errors.fromAccountId} />
              )}
            />
            <FieldError errors={[errors.fromAccountId]} />
          </Field>
          <Field data-invalid={!!errors.toAccountId}>
            <FieldLabel>To</FieldLabel>
            <Controller
              control={form.control}
              name="toAccountId"
              render={({ field }) => (
                <Combobox value={field.value} onChange={field.onChange} options={accounts} ariaLabel="To account" placeholder="Choose an account…" invalid={!!errors.toAccountId} />
              )}
            />
            <FieldError errors={[errors.toAccountId]} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field data-invalid={!!errors.documentDate}>
            <FieldLabel htmlFor="transfer-date">Date</FieldLabel>
            <Input id="transfer-date" type="date" {...form.register("documentDate")} />
            <FieldError errors={[errors.documentDate]} />
          </Field>
          <Field data-invalid={!!errors.amount}>
            <FieldLabel htmlFor="transfer-amount">Amount</FieldLabel>
            <Input id="transfer-amount" inputMode="decimal" className="text-right tabular-nums" {...form.register("amount")} />
            <FieldError errors={[errors.amount]} />
          </Field>
          <Field data-invalid={!!errors.reference}>
            <FieldLabel htmlFor="transfer-reference">Reference</FieldLabel>
            <Input id="transfer-reference" {...form.register("reference")} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="transfer-notes">Notes</FieldLabel>
          <Textarea id="transfer-notes" rows={2} {...form.register("notes")} />
          <FieldDescription>Paying a credit card bill or depositing undeposited funds is a transfer too.</FieldDescription>
        </Field>
      </FieldGroup>
      <div className="mt-6 flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : transferId ? "Save changes" : "Record transfer"}
        </Button>
      </div>
    </form>
  );
}

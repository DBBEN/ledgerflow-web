"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { saveBankAccount } from "../actions";
import { BANK_KINDS, bankAccountSchema, type BankAccountInput } from "../schemas";

// Adds a bank, e-wallet, credit card or cash account (a ledger account plus bank details), or
// edits one. The kind of an existing account is fixed.
export function BankAccountDialog({
  orgSlug,
  accountId,
  defaultValues,
  trigger,
  defaultOpen = false,
}: {
  orgSlug: string;
  accountId?: string;
  defaultValues: BankAccountInput;
  trigger: React.ReactNode;
  // Opened from the header's + New menu.
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<BankAccountInput>({ resolver: zodResolver(bankAccountSchema), defaultValues });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await saveBankAccount(orgSlug, accountId ?? null, values);
      if (!result.ok) return setError(result.error);
      toast.success(accountId ? "Account updated" : "Account added");
      setOpen(false);
      if (!accountId) form.reset(defaultValues);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{accountId ? "Edit account details" : "Add a bank, e-wallet or card"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={error} />
            <Field data-invalid={!!errors.kind}>
              <FieldLabel htmlFor="bank-kind">Kind</FieldLabel>
              <Controller
                control={form.control}
                name="kind"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={Boolean(accountId)}>
                    <SelectTrigger id="bank-kind" className="w-full">
                      <SelectValue>{BANK_KINDS.find((k) => k.value === field.value)?.label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {BANK_KINDS.map((k) => (
                        <SelectItem key={k.value} value={k.value}>
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>It is added to the chart of accounts{accountId ? "" : "; a credit card is a liability"}.</FieldDescription>
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.code}>
                <FieldLabel htmlFor="bank-code">Account code</FieldLabel>
                <Input id="bank-code" {...form.register("code")} />
                <FieldError errors={[errors.code]} />
              </Field>
              <Field data-invalid={!!errors.name} className="sm:col-span-2">
                <FieldLabel htmlFor="bank-name">Name</FieldLabel>
                <Input id="bank-name" placeholder="BDO Savings" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.institution} className="sm:col-span-2">
                <FieldLabel htmlFor="bank-institution">Bank or provider</FieldLabel>
                <Input id="bank-institution" placeholder="BDO, BPI, GCash, Maya…" {...form.register("institution")} />
                <FieldError errors={[errors.institution]} />
              </Field>
              <Field data-invalid={!!errors.accountNumberLast4}>
                <FieldLabel htmlFor="bank-last4">Last 4 digits</FieldLabel>
                <Input id="bank-last4" inputMode="numeric" maxLength={4} {...form.register("accountNumberLast4")} />
                <FieldError errors={[errors.accountNumberLast4]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="bank-description">Notes</FieldLabel>
              <Input id="bank-description" {...form.register("description")} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

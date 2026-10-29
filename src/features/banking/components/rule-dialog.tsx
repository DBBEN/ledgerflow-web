"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/shared/combobox";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { FormError } from "@/components/shared/form-error";
import { deleteBankRule, saveBankRule } from "../actions";
import type { BankingLookups } from "../queries";
import { bankRuleSchema, type BankRuleInput } from "../schemas";

const ALL = "all";
const DIRECTIONS = { any: "Money in or out", in: "Money in", out: "Money out" } as const;

// A rule suggests how to record statement lines whose description contains a text.
export function RuleDialog({
  orgSlug,
  ruleId,
  defaultValues,
  lookups,
  trigger,
}: {
  orgSlug: string;
  ruleId?: string;
  defaultValues: BankRuleInput;
  lookups: BankingLookups;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<BankRuleInput>({ resolver: zodResolver(bankRuleSchema), defaultValues });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const r = await saveBankRule(orgSlug, ruleId ?? null, values);
      if (!r.ok) return setError(r.error);
      toast.success(ruleId ? "Rule updated" : "Rule added");
      setOpen(false);
      if (!ruleId) form.reset(defaultValues);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{ruleId ? "Edit bank rule" : "New bank rule"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={error} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="rule-name">Name</FieldLabel>
                <Input id="rule-name" placeholder="Electricity" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
              <Field data-invalid={!!errors.matchText}>
                <FieldLabel htmlFor="rule-text">Description contains</FieldLabel>
                <Input id="rule-text" placeholder="MERALCO" {...form.register("matchText")} />
                <FieldError errors={[errors.matchText]} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="rule-direction">Applies to</FieldLabel>
                <Controller
                  control={form.control}
                  name="direction"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="rule-direction" className="w-full">
                        <SelectValue>{DIRECTIONS[field.value]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(DIRECTIONS).map(([k, v]) => (
                          <SelectItem key={k} value={k}>
                            {v}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="rule-account">On</FieldLabel>
                <Controller
                  control={form.control}
                  name="accountId"
                  render={({ field }) => (
                    <Select value={field.value || ALL} onValueChange={(v) => field.onChange(v === ALL ? "" : v)}>
                      <SelectTrigger id="rule-account" className="w-full">
                        <SelectValue>{lookups.moneyAccounts.find((a) => a.value === field.value)?.label ?? "Every account"}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>Every account</SelectItem>
                        {lookups.moneyAccounts.map((a) => (
                          <SelectItem key={a.value} value={a.value}>
                            {a.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.amountMin}>
                <FieldLabel htmlFor="rule-min">Amount from</FieldLabel>
                <Input id="rule-min" inputMode="decimal" className="text-right" {...form.register("amountMin")} />
                <FieldError errors={[errors.amountMin]} />
              </Field>
              <Field data-invalid={!!errors.amountMax}>
                <FieldLabel htmlFor="rule-max">Amount to</FieldLabel>
                <Input id="rule-max" inputMode="decimal" className="text-right" {...form.register("amountMax")} />
                <FieldError errors={[errors.amountMax]} />
              </Field>
              <Field data-invalid={!!errors.priority}>
                <FieldLabel htmlFor="rule-priority">Priority</FieldLabel>
                <Input id="rule-priority" type="number" min={1} max={999} {...form.register("priority")} />
                <FieldError errors={[errors.priority]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.categoryAccountId}>
              <FieldLabel>Record to account</FieldLabel>
              <Controller
                control={form.control}
                name="categoryAccountId"
                render={({ field }) => (
                  <Combobox value={field.value} onChange={field.onChange} options={lookups.categoryAccounts} ariaLabel="Record to account" placeholder="Choose an account…" invalid={!!errors.categoryAccountId} />
                )}
              />
              <FieldError errors={[errors.categoryAccountId]} />
              <FieldDescription>Expense accounts are recorded as expenses (with VAT if set); others as a journal.</FieldDescription>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Vendor (optional)</FieldLabel>
                <Controller
                  control={form.control}
                  name="contactId"
                  render={({ field }) => <Combobox value={field.value} onChange={field.onChange} options={lookups.contacts} ariaLabel="Vendor" placeholder="None" />}
                />
              </Field>
              <Field>
                <FieldLabel>VAT (optional)</FieldLabel>
                <Controller
                  control={form.control}
                  name="taxCodeId"
                  render={({ field }) => <Combobox value={field.value} onChange={field.onChange} options={lookups.vatCodes} ariaLabel="VAT code" placeholder="None" />}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Controller
                control={form.control}
                name="isActive"
                render={({ field }) => <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />}
              />
              Active
            </label>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save rule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteRuleButton({ orgSlug, ruleId }: { orgSlug: string; ruleId: string }) {
  return (
    <ConfirmButton
      label="Delete"
      title="Delete this rule?"
      description="Lines already recorded stay as they are; suggestions for lines still in review are refreshed."
      confirmLabel="Delete rule"
      variant="ghost"
      destructive
      successMessage="Rule deleted"
      onConfirm={() => deleteBankRule(orgSlug, ruleId)}
    />
  );
}

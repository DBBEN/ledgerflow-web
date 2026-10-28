"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { createAccount, updateAccount } from "../actions";
import {
  ACCOUNT_SUBTYPES,
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  SUBTYPE_LABELS,
  SYSTEM_ONLY_SUBTYPES,
  accountSchema,
  accountTypeOf,
  type AccountInput,
} from "../schemas";
import type { AccountRow } from "../queries";

const NO_PARENT = "none";

export function AccountDialog({
  orgSlug,
  accounts,
  account,
  trigger,
}: {
  orgSlug: string;
  accounts: AccountRow[];
  account?: AccountRow;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isSystem = Boolean(account?.systemKey);

  const form = useForm<AccountInput>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      code: account?.code ?? "",
      name: account?.name ?? "",
      accountSubtype: account?.accountSubtype ?? "expense",
      parentId: account?.parentId ?? null,
      description: account?.description ?? "",
    },
  });
  const { errors } = form.formState;
  const subtype = useWatch({ control: form.control, name: "accountSubtype" });
  const type = accountTypeOf(subtype);
  const parents = accounts.filter((a) => a.accountType === type && a.id !== account?.id && a.isActive);

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = account ? await updateAccount(orgSlug, account.id, values) : await createAccount(orgSlug, values);
      if (!result.ok) return setError(result.error);
      toast.success(account ? "Account updated" : "Account created");
      setOpen(false);
      if (!account) form.reset();
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{account ? "Edit account" : "New account"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={error} />
            <Field data-invalid={!!errors.accountSubtype}>
              <FieldLabel htmlFor="accountSubtype">Account type</FieldLabel>
              <Controller
                control={form.control}
                name="accountSubtype"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(v) => { field.onChange(v); form.setValue("parentId", null); }} disabled={isSystem}>
                    <SelectTrigger id="accountSubtype" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_TYPES.map((t) => (
                        <SelectGroup key={t}>
                          <SelectLabel>{ACCOUNT_TYPE_LABELS[t]}</SelectLabel>
                          {ACCOUNT_SUBTYPES.filter((s) => accountTypeOf(s) === t && (isSystem || !SYSTEM_ONLY_SUBTYPES.includes(s))).map((s) => (
                            <SelectItem key={s} value={s}>
                              {SUBTYPE_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {isSystem ? <FieldDescription>LedgerFlow posts to this account automatically, so its type is fixed.</FieldDescription> : null}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.code}>
                <FieldLabel htmlFor="code">Code</FieldLabel>
                <Input id="code" {...form.register("code")} />
                <FieldError errors={[errors.code]} />
              </Field>
              <Field data-invalid={!!errors.name} className="sm:col-span-2">
                <FieldLabel htmlFor="account-name">Name</FieldLabel>
                <Input id="account-name" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="parentId">Sub-account of</FieldLabel>
              <Controller
                control={form.control}
                name="parentId"
                render={({ field }) => (
                  <Select value={field.value ?? NO_PARENT} onValueChange={(v) => field.onChange(v === NO_PARENT ? null : v)}>
                    <SelectTrigger id="parentId" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PARENT}>None</SelectItem>
                      {parents.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.code} · {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="description">Description</FieldLabel>
              <Textarea id="description" rows={2} {...form.register("description")} />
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

"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveApprovalSettings } from "../actions";
import { APPROVAL_TYPES, type ApprovalSettingsInput, type ApprovalType } from "../schemas";

export function ApprovalSettingsForm({ orgSlug, initial, currency }: { orgSlug: string; initial: ApprovalSettingsInput; currency: string }) {
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const toggle = (type: ApprovalType, on: boolean) =>
    setValues((v) => ({ ...v, documentTypes: on ? [...(v.documentTypes ?? []), type] : (v.documentTypes ?? []).filter((t) => t !== type) }));

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveApprovalSettings(orgSlug, values);
          if (result.ok) toast.success("Approval settings saved");
          else toast.error(result.error);
        });
      }}
    >
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={values.enabled} onCheckedChange={(v) => setValues((s) => ({ ...s, enabled: v === true }))} />
        Require approval before these documents post
      </label>
      <fieldset className="grid gap-2 sm:grid-cols-3" disabled={!values.enabled}>
        {APPROVAL_TYPES.map((t) => (
          <label key={t.type} className="flex items-center gap-2 text-sm">
            <Checkbox checked={values.documentTypes?.includes(t.type)} disabled={!values.enabled} onCheckedChange={(v) => toggle(t.type, v === true)} />
            {t.label}
          </label>
        ))}
      </fieldset>
      <Field className="max-w-xs">
        <FieldLabel htmlFor="min-amount">From an amount of ({currency})</FieldLabel>
        <Input
          id="min-amount"
          inputMode="decimal"
          className="text-right tabular-nums"
          placeholder="Any amount"
          disabled={!values.enabled}
          value={values.minAmount}
          onChange={(e) => setValues((s) => ({ ...s, minAmount: e.target.value }))}
        />
        <FieldDescription>Totals in another currency are compared at their exchange rate. Leave empty for every amount.</FieldDescription>
      </Field>
      <p className="text-xs text-muted-foreground">
        Admins and Accountants approve; their own documents post directly. Everyone else&apos;s are sent for approval when posted.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

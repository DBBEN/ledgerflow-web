"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveOnlinePaymentSettings } from "../settings-actions";

export function OnlinePaymentSettingsForm({
  orgSlug,
  initial,
  providers,
  accounts,
}: {
  orgSlug: string;
  initial: { enabled: boolean; provider: string; accountId: string };
  providers: { key: string; label: string; currencies: readonly string[] }[];
  accounts: { id: string; code: string; name: string }[];
}) {
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const provider = providers.find((p) => p.key === values.provider);

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveOnlinePaymentSettings(orgSlug, values);
          if (result.ok) toast.success("Online payment settings saved");
          else toast.error(result.error);
        });
      }}
    >
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={values.enabled} onCheckedChange={(v) => setValues((s) => ({ ...s, enabled: v === true }))} />
        Let customers pay invoices online from their portal link
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="provider">Payment provider</FieldLabel>
          <Select value={values.provider || undefined} onValueChange={(v) => setValues((s) => ({ ...s, provider: v }))} disabled={!values.enabled}>
            <SelectTrigger id="provider" className="w-full">
              <SelectValue placeholder={providers.length ? "Choose a provider" : "None configured"} />
            </SelectTrigger>
            <SelectContent>
              {providers.map((p) => (
                <SelectItem key={p.key} value={p.key}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>{provider ? `Charges in ${provider.currencies.join(", ")}.` : "Providers are set up by your administrator (environment)."}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="deposit">Record payments in</FieldLabel>
          <Select value={values.accountId || undefined} onValueChange={(v) => setValues((s) => ({ ...s, accountId: v }))} disabled={!values.enabled}>
            <SelectTrigger id="deposit" className="w-full">
              <SelectValue placeholder="Choose an account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>Usually Undeposited Funds, moved to the bank when the provider pays out (net of fees).</FieldDescription>
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Payments are recorded as you, with your permissions, when the provider confirms them.</p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

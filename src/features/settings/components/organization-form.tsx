"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { MONTHS } from "@/features/organizations/schemas";
import { updateOrganizationProfile } from "../actions";
import { organizationProfileSchema, type OrganizationProfileInput } from "../schemas";

export function OrganizationForm({
  orgSlug,
  defaultValues,
  disabled,
}: {
  orgSlug: string;
  defaultValues: OrganizationProfileInput;
  disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<OrganizationProfileInput>({ resolver: zodResolver(organizationProfileSchema), defaultValues });

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await updateOrganizationProfile(orgSlug, values);
          if (!result.ok) return setError(result.error);
          toast.success("Organization updated");
        }),
      )}
    >
      <fieldset disabled={disabled}>
        <FieldGroup>
          <FormError message={error} />
          <Field data-invalid={!!form.formState.errors.name}>
            <FieldLabel htmlFor="org-name">Display name</FieldLabel>
            <Input id="org-name" {...form.register("name")} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="fiscalYearStartMonth">Fiscal year starts in</FieldLabel>
              <Controller
                control={form.control}
                name="fiscalYearStartMonth"
                render={({ field }) => (
                  <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))} disabled={disabled}>
                    <SelectTrigger id="fiscalYearStartMonth" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTHS.map((m, i) => (
                        <SelectItem key={m} value={String(i + 1)}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="timezone">Time zone</FieldLabel>
              <Input id="timezone" {...form.register("timezone")} />
            </Field>
          </div>
          {disabled ? null : (
            <Button type="submit" disabled={pending} className="w-fit">
              {pending ? "Saving…" : "Save"}
            </Button>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

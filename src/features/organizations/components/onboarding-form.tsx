"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { createOrganization } from "../actions";
import {
  MONTHS,
  REGISTRATION_LABELS,
  REGISTRATION_TYPES,
  onboardingSchema,
  slugify,
  type OnboardingInput,
  type OnboardingValues,
} from "../schemas";

function firstDayOfYear() {
  return `${new Date().getFullYear()}-01-01`;
}

export function OnboardingForm() {
  const [error, setError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<OnboardingInput, unknown, OnboardingValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      name: "",
      slug: "",
      registeredName: "",
      tin: "",
      branchCode: "000",
      businessStyle: "",
      address: { line1: "", city: "", province: "", postalCode: "" },
      registrationType: "vat_registered",
      vatRate: "12",
      percentageTaxEnabled: true,
      percentageTaxRate: "3",
      withholdingEnabled: false,
      pricesIncludeTax: false,
      fiscalYearStartMonth: 1,
      booksStartDate: firstDayOfYear(),
    },
  });
  const { errors } = form.formState;
  const registrationType = useWatch({ control: form.control, name: "registrationType" });
  const percentageTaxEnabled = useWatch({ control: form.control, name: "percentageTaxEnabled" });
  const isVat = registrationType === "vat_registered";

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await createOrganization(values);
      if (result && !result.ok) setError(result.error);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <FormError message={error} />

      <FieldSet>
        <FieldLegend>Your business</FieldLegend>
        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Business name</FieldLabel>
            <Input
              id="name"
              {...form.register("name", {
                onChange: (e) => {
                  if (!slugEdited) form.setValue("slug", slugify(e.target.value));
                  if (!form.getFieldState("registeredName").isDirty) form.setValue("registeredName", e.target.value);
                },
              })}
            />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field data-invalid={!!errors.slug}>
            <FieldLabel htmlFor="slug">Web address</FieldLabel>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="shrink-0">/o/</span>
              <Input id="slug" {...form.register("slug", { onChange: () => setSlugEdited(true) })} />
            </div>
            <FieldError errors={[errors.slug]} />
          </Field>
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>BIR registration</FieldLegend>
        <FieldDescription>As shown on your Certificate of Registration (BIR Form 2303). You can change these later.</FieldDescription>
        <FieldGroup>
          <Field data-invalid={!!errors.registeredName}>
            <FieldLabel htmlFor="registeredName">Registered name</FieldLabel>
            <Input id="registeredName" {...form.register("registeredName")} />
            <FieldError errors={[errors.registeredName]} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field data-invalid={!!errors.tin} className="sm:col-span-2">
              <FieldLabel htmlFor="tin">TIN</FieldLabel>
              <Input id="tin" placeholder="123-456-789" {...form.register("tin")} />
              <FieldError errors={[errors.tin]} />
            </Field>
            <Field data-invalid={!!errors.branchCode}>
              <FieldLabel htmlFor="branchCode">Branch code</FieldLabel>
              <Input id="branchCode" {...form.register("branchCode")} />
              <FieldError errors={[errors.branchCode]} />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="businessStyle">Business style</FieldLabel>
            <Input id="businessStyle" {...form.register("businessStyle")} />
          </Field>
          <Field>
            <FieldLabel htmlFor="address.line1">Registered address</FieldLabel>
            <Input id="address.line1" placeholder="Street, building" {...form.register("address.line1")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input aria-label="City" placeholder="City / municipality" {...form.register("address.city")} />
            <Input aria-label="Province" placeholder="Province" {...form.register("address.province")} />
            <Input aria-label="ZIP code" placeholder="ZIP code" {...form.register("address.postalCode")} />
          </div>

          <Field data-invalid={!!errors.registrationType}>
            <FieldLabel htmlFor="registrationType">Tax registration</FieldLabel>
            <Controller
              control={form.control}
              name="registrationType"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="registrationType" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REGISTRATION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {REGISTRATION_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldDescription>
              {isVat
                ? "VAT is added to sales and claimed on purchases."
                : "VAT fields are hidden. VAT you pay suppliers is part of your costs."}
            </FieldDescription>
          </Field>

          {isVat ? (
            <>
              <Field data-invalid={!!errors.vatRate} className="max-w-40">
                <FieldLabel htmlFor="vatRate">VAT rate (%)</FieldLabel>
                <Input id="vatRate" inputMode="decimal" {...form.register("vatRate")} />
                <FieldError errors={[errors.vatRate]} />
              </Field>
              <CheckboxField control={form.control} name="pricesIncludeTax" label="Prices include VAT by default" />
            </>
          ) : (
            <>
              <CheckboxField control={form.control} name="percentageTaxEnabled" label="I pay percentage tax on sales" />
              {percentageTaxEnabled ? (
                <Field data-invalid={!!errors.percentageTaxRate} className="max-w-40">
                  <FieldLabel htmlFor="percentageTaxRate">Percentage tax rate (%)</FieldLabel>
                  <Input id="percentageTaxRate" inputMode="decimal" {...form.register("percentageTaxRate")} />
                  <FieldError errors={[errors.percentageTaxRate]} />
                </Field>
              ) : null}
            </>
          )}

          <CheckboxField
            control={form.control}
            name="withholdingEnabled"
            label="Track withholding tax"
            description="For businesses whose customers withhold tax (BIR Form 2307), or that withhold from suppliers."
          />
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Books</FieldLegend>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="fiscalYearStartMonth">Fiscal year starts in</FieldLabel>
              <Controller
                control={form.control}
                name="fiscalYearStartMonth"
                render={({ field }) => (
                  <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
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
            <Field data-invalid={!!errors.booksStartDate}>
              <FieldLabel htmlFor="booksStartDate">Start recording from</FieldLabel>
              <Input id="booksStartDate" type="date" {...form.register("booksStartDate")} />
              <FieldDescription>Opening balances are dated the day before.</FieldDescription>
              <FieldError errors={[errors.booksStartDate]} />
            </Field>
          </div>
        </FieldGroup>
      </FieldSet>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Setting up your books…" : "Create organization"}
      </Button>
    </form>
  );
}

function CheckboxField({
  control,
  name,
  label,
  description,
}: {
  control: ReturnType<typeof useForm<OnboardingInput, unknown, OnboardingValues>>["control"];
  name: "pricesIncludeTax" | "percentageTaxEnabled" | "withholdingEnabled";
  label: string;
  description?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Field orientation="horizontal">
          <Checkbox id={name} checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
          <div>
            <FieldLabel htmlFor={name} className="font-normal">
              {label}
            </FieldLabel>
            {description ? <FieldDescription>{description}</FieldDescription> : null}
          </div>
        </Field>
      )}
    />
  );
}

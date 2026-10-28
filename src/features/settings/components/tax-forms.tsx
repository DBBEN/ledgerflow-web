"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { REGISTRATION_LABELS, REGISTRATION_TYPES } from "@/features/organizations/schemas";
import { changeTaxRegistration, updateTaxDetails, updateTaxPreferences } from "../actions";
import { registrationChangeSchema, taxDetailsSchema, type RegistrationChangeInput, type TaxDetailsInput } from "../schemas";

export function TaxDetailsForm({
  orgSlug,
  taxProfileId,
  defaultValues,
  disabled,
}: {
  orgSlug: string;
  taxProfileId: string;
  defaultValues: TaxDetailsInput;
  disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<TaxDetailsInput>({ resolver: zodResolver(taxDetailsSchema), defaultValues });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await updateTaxDetails(orgSlug, taxProfileId, values);
          if (!result.ok) return setError(result.error);
          toast.success("Tax details saved");
        }),
      )}
    >
      <fieldset disabled={disabled}>
        <FieldGroup>
          <FormError message={error} />
          <Field data-invalid={!!errors.registeredName}>
            <FieldLabel htmlFor="registeredName">Registered name</FieldLabel>
            <Input id="registeredName" {...form.register("registeredName")} />
            <FieldError errors={[errors.registeredName]} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field data-invalid={!!errors.tin} className="sm:col-span-2">
              <FieldLabel htmlFor="tin">TIN</FieldLabel>
              <Input id="tin" {...form.register("tin")} />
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
            <Input id="address.line1" {...form.register("address.line1")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input aria-label="City" placeholder="City / municipality" {...form.register("address.city")} />
            <Input aria-label="Province" placeholder="Province" {...form.register("address.province")} />
            <Input aria-label="ZIP code" placeholder="ZIP code" {...form.register("address.postalCode")} />
          </div>
          <Field>
            <FieldLabel htmlFor="casPermitNo">CAS / e-invoicing acknowledgement no.</FieldLabel>
            <Input id="casPermitNo" {...form.register("casPermitNo")} />
            <FieldDescription>Printed on invoices if provided. Ask your accountant whether you need one.</FieldDescription>
          </Field>
          {disabled ? null : (
            <Button type="submit" disabled={pending} className="w-fit">
              {pending ? "Saving…" : "Save details"}
            </Button>
          )}
        </FieldGroup>
      </fieldset>
    </form>
  );
}

export function TaxPreferencesForm({
  orgSlug,
  withholdingEnabled,
  pricesIncludeTax,
  isVat,
  disabled,
}: {
  orgSlug: string;
  withholdingEnabled: boolean;
  pricesIncludeTax: boolean;
  isVat: boolean;
  disabled: boolean;
}) {
  const [values, setValues] = useState({ withholdingEnabled, pricesIncludeTax });
  const [pending, startTransition] = useTransition();
  const dirty = values.withholdingEnabled !== withholdingEnabled || values.pricesIncludeTax !== pricesIncludeTax;

  return (
    <FieldGroup>
      <Field orientation="horizontal">
        <Checkbox
          id="withholdingEnabled"
          checked={values.withholdingEnabled}
          disabled={disabled}
          onCheckedChange={(v) => setValues((s) => ({ ...s, withholdingEnabled: v === true }))}
        />
        <div>
          <FieldLabel htmlFor="withholdingEnabled" className="font-normal">
            Track withholding tax
          </FieldLabel>
          <FieldDescription>Adds the CWT receivable and EWT payable accounts and the withholding tax codes.</FieldDescription>
        </div>
      </Field>
      {isVat ? (
        <Field orientation="horizontal">
          <Checkbox
            id="pricesIncludeTax"
            checked={values.pricesIncludeTax}
            disabled={disabled}
            onCheckedChange={(v) => setValues((s) => ({ ...s, pricesIncludeTax: v === true }))}
          />
          <FieldLabel htmlFor="pricesIncludeTax" className="font-normal">
            Prices include VAT by default
          </FieldLabel>
        </Field>
      ) : null}
      {disabled ? null : (
        <Button
          className="w-fit"
          disabled={!dirty || pending}
          onClick={() =>
            startTransition(async () => {
              const result = await updateTaxPreferences(orgSlug, values);
              if (result.ok) toast.success("Preferences saved");
              else toast.error(result.error);
            })
          }
        >
          {pending ? "Saving…" : "Save preferences"}
        </Button>
      )}
    </FieldGroup>
  );
}

export function RegistrationChangeDialog({ orgSlug, current }: { orgSlug: string; current: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<RegistrationChangeInput>({
    resolver: zodResolver(registrationChangeSchema),
    defaultValues: {
      effectiveFrom: "",
      registrationType: current === "vat_registered" ? "non_vat" : "vat_registered",
      vatRate: "12",
      percentageTaxEnabled: true,
      percentageTaxRate: "3",
    },
  });
  const { errors } = form.formState;
  const type = useWatch({ control: form.control, name: "registrationType" });
  const pct = useWatch({ control: form.control, name: "percentageTaxEnabled" });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Change registration</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change tax registration</DialogTitle>
          <DialogDescription>
            Starts a new period, for example when you become VAT-registered. Documents dated before the change keep
            the old rules.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={form.handleSubmit((values) =>
            startTransition(async () => {
              setError(null);
              const result = await changeTaxRegistration(orgSlug, values);
              if (!result.ok) return setError(result.error);
              toast.success("Registration change saved");
              setOpen(false);
            }),
          )}
        >
          <FieldGroup>
            <FormError message={error} />
            <Field data-invalid={!!errors.effectiveFrom}>
              <FieldLabel htmlFor="effectiveFrom">Effective from</FieldLabel>
              <Input id="effectiveFrom" type="date" {...form.register("effectiveFrom")} />
              <FieldError errors={[errors.effectiveFrom]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="registrationType">New registration</FieldLabel>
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
            </Field>
            {type === "vat_registered" ? (
              <Field data-invalid={!!errors.vatRate} className="max-w-40">
                <FieldLabel htmlFor="vatRate">VAT rate (%)</FieldLabel>
                <Input id="vatRate" inputMode="decimal" {...form.register("vatRate")} />
                <FieldError errors={[errors.vatRate]} />
              </Field>
            ) : (
              <>
                <Controller
                  control={form.control}
                  name="percentageTaxEnabled"
                  render={({ field }) => (
                    <Field orientation="horizontal">
                      <Checkbox id="pt" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                      <FieldLabel htmlFor="pt" className="font-normal">
                        Percentage tax applies
                      </FieldLabel>
                    </Field>
                  )}
                />
                {pct ? (
                  <Field data-invalid={!!errors.percentageTaxRate} className="max-w-40">
                    <FieldLabel htmlFor="percentageTaxRate">Percentage tax rate (%)</FieldLabel>
                    <Input id="percentageTaxRate" inputMode="decimal" {...form.register("percentageTaxRate")} />
                    <FieldError errors={[errors.percentageTaxRate]} />
                  </Field>
                ) : null}
              </>
            )}
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save change"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

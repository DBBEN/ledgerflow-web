"use client";

import { useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { saveContact } from "../actions";
import { VAT_STATUSES, VAT_STATUS_LABELS, contactSchema, type ContactInput, type ContactRole, type ContactValues } from "../schemas";

const NONE = "none";

export function ContactForm({
  orgSlug,
  role,
  contactId,
  defaultValues,
  paymentTerms,
  withholdingCodes,
  withholdingEnabled,
  currencies,
  baseCurrency,
}: {
  orgSlug: string;
  role: ContactRole;
  contactId?: string;
  defaultValues: ContactInput;
  paymentTerms: { id: string; name: string }[];
  withholdingCodes: { id: string; code: string; description: string; payee_type: string | null }[];
  withholdingEnabled: boolean;
  currencies: { code: string; name: string }[];
  baseCurrency: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<ContactInput, unknown, ContactValues>({ resolver: zodResolver(contactSchema), defaultValues });
  const { errors } = form.formState;
  const persons = useFieldArray({ control: form.control, name: "persons" });
  const addresses = useFieldArray({ control: form.control, name: "addresses" });
  const [isAgent, entityType, isCustomer, isVendor] = useWatch({
    control: form.control,
    name: ["isWithholdingAgent", "entityType", "isCustomer", "isVendor"],
  });
  const label = role === "vendor" ? "Vendor" : "Customer";
  // Vendor ATCs follow the vendor's entity type (individual or corporation).
  const vendorCodes = withholdingCodes.filter((c) => !c.payee_type || c.payee_type === entityType);

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await saveContact(orgSlug, role, contactId ?? null, values);
      if (result && !result.ok) setError(result.error);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <FormError message={error} />

      <FieldSet>
        <FieldLegend>{label}</FieldLegend>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.displayName}>
              <FieldLabel htmlFor="displayName">Display name</FieldLabel>
              <Input id="displayName" {...form.register("displayName")} />
              <FieldError errors={[errors.displayName]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="companyName">Registered name</FieldLabel>
              <Input id="companyName" {...form.register("companyName")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="entityType">Type</FieldLabel>
              <Controller
                control={form.control}
                name="entityType"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="entityType" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="corporation">Business / corporation</SelectItem>
                      <SelectItem value="individual">Individual</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field data-invalid={!!errors.tin}>
              <FieldLabel htmlFor="tin">TIN</FieldLabel>
              <Input id="tin" placeholder="123-456-789" {...form.register("tin")} />
              <FieldError errors={[errors.tin]} />
            </Field>
            <Field data-invalid={!!errors.tinBranchCode}>
              <FieldLabel htmlFor="tinBranchCode">Branch code</FieldLabel>
              <Input id="tinBranchCode" placeholder="000" {...form.register("tinBranchCode")} />
              <FieldError errors={[errors.tinBranchCode]} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="vatStatus">VAT status</FieldLabel>
              <Controller
                control={form.control}
                name="vatStatus"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="vatStatus" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VAT_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {VAT_STATUS_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="currencyCode">Currency</FieldLabel>
              <Controller
                control={form.control}
                name="currencyCode"
                render={({ field }) => (
                  <Select value={field.value || baseCurrency} onValueChange={(v) => field.onChange(v === baseCurrency ? "" : v)}>
                    <SelectTrigger id="currencyCode" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {currencies.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} · {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldDescription>Documents and payments are in this currency. It can&apos;t change once they exist.</FieldDescription>
            </Field>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" type="email" {...form.register("email")} />
              <FieldError errors={[errors.email]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="phone">Phone</FieldLabel>
              <Input id="phone" {...form.register("phone")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="paymentTermsId">Payment terms</FieldLabel>
              <Controller
                control={form.control}
                name="paymentTermsId"
                render={({ field }) => (
                  <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                    <SelectTrigger id="paymentTermsId" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Organization default</SelectItem>
                      {paymentTerms.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field data-invalid={!!errors.creditLimit}>
              <FieldLabel htmlFor="creditLimit">Credit limit</FieldLabel>
              <Input id="creditLimit" inputMode="decimal" {...form.register("creditLimit")} />
              <FieldError errors={[errors.creditLimit]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="website">Website</FieldLabel>
              <Input id="website" {...form.register("website")} />
            </Field>
          </div>
          <Controller
            control={form.control}
            name={role === "vendor" ? "isCustomer" : "isVendor"}
            render={({ field }) => (
              <Field orientation="horizontal">
                <Checkbox id="alsoOther" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                <FieldLabel htmlFor="alsoOther" className="font-normal">
                  {role === "vendor" ? "Also a customer" : "Also a vendor (supplier)"}
                </FieldLabel>
              </Field>
            )}
          />
          <FieldError errors={[errors.isCustomer]} />
          {isCustomer ? (
            <Controller
              control={form.control}
              name="sendReminders"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox id="sendReminders" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                  <FieldLabel htmlFor="sendReminders" className="font-normal">
                    Send payment reminders for unpaid invoices (when reminders are on in Settings)
                  </FieldLabel>
                </Field>
              )}
            />
          ) : null}
        </FieldGroup>
      </FieldSet>

      {withholdingEnabled ? (
        <FieldSet>
          <FieldLegend>Withholding tax</FieldLegend>
          <FieldGroup>
            {isCustomer ? (
            <Controller
              control={form.control}
              name="isWithholdingAgent"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox id="isWithholdingAgent" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                  <div>
                    <FieldLabel htmlFor="isWithholdingAgent" className="font-normal">
                      This customer withholds tax from our payments
                    </FieldLabel>
                    <FieldDescription>They give us BIR Form 2307 for the tax withheld.</FieldDescription>
                  </div>
                </Field>
              )}
            />
            ) : null}
            {isCustomer && isAgent ? (
              <Field className="max-w-md">
                <FieldLabel htmlFor="defaultSalesWithholdingCodeId">Usual ATC</FieldLabel>
                <Controller
                  control={form.control}
                  name="defaultSalesWithholdingCodeId"
                  render={({ field }) => (
                    <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                      <SelectTrigger id="defaultSalesWithholdingCodeId" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Choose per invoice</SelectItem>
                        {withholdingCodes
                          .filter((c) => !c.payee_type || c.payee_type === "corporation" || entityType === "individual")
                          .map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.code} · {c.description}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>The ATC depends on what you sell them and whether we are an individual or a corporation.</FieldDescription>
              </Field>
            ) : null}
            {isVendor ? (
              <Field className="max-w-md">
                <FieldLabel htmlFor="defaultPurchaseWithholdingCodeId">Tax we withhold from this vendor (ATC)</FieldLabel>
                <Controller
                  control={form.control}
                  name="defaultPurchaseWithholdingCodeId"
                  render={({ field }) => (
                    <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                      <SelectTrigger id="defaultPurchaseWithholdingCodeId" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>None by default</SelectItem>
                        {vendorCodes.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.code} · {c.description}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>Filled in on new bills and expenses; we issue them BIR Form 2307 for it.</FieldDescription>
              </Field>
            ) : null}
          </FieldGroup>
        </FieldSet>
      ) : null}

      <FieldSet>
        <FieldLegend>Addresses</FieldLegend>
        <div className="space-y-3">
          {addresses.fields.map((f, i) => (
            <div key={f.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-12">
              <Controller
                control={form.control}
                name={`addresses.${i}.kind`}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="sm:col-span-2" aria-label={`Address ${i + 1} type`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="billing">Billing</SelectItem>
                      <SelectItem value="shipping">Shipping</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <Input className="sm:col-span-4" aria-label={`Address ${i + 1} street`} placeholder="Street, building" {...form.register(`addresses.${i}.line1`)} />
              <Input className="sm:col-span-2" aria-label={`Address ${i + 1} city`} placeholder="City" {...form.register(`addresses.${i}.city`)} />
              <Input className="sm:col-span-2" aria-label={`Address ${i + 1} province`} placeholder="Province" {...form.register(`addresses.${i}.province`)} />
              <Input className="sm:col-span-1" aria-label={`Address ${i + 1} ZIP`} placeholder="ZIP" {...form.register(`addresses.${i}.postalCode`)} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove address ${i + 1}`} onClick={() => addresses.remove(i)}>
                <Trash2Icon />
              </Button>
              <Controller
                control={form.control}
                name={`addresses.${i}.isDefault`}
                render={({ field }) => (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-12">
                    <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                    Default for its type
                  </label>
                )}
              />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => addresses.append({ kind: "shipping", line1: "", city: "", province: "", postalCode: "", isDefault: false })}
          >
            <PlusIcon />
            Add address
          </Button>
        </div>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Contact persons</FieldLegend>
        <div className="space-y-3">
          {persons.fields.map((f, i) => (
            <div key={f.id} className="grid gap-2 sm:grid-cols-12">
              <Input className="sm:col-span-3" aria-label={`Person ${i + 1} name`} placeholder="Name" {...form.register(`persons.${i}.name`)} />
              <Input className="sm:col-span-3" aria-label={`Person ${i + 1} email`} placeholder="Email" {...form.register(`persons.${i}.email`)} />
              <Input className="sm:col-span-2" aria-label={`Person ${i + 1} phone`} placeholder="Phone" {...form.register(`persons.${i}.phone`)} />
              <Input className="sm:col-span-3" aria-label={`Person ${i + 1} position`} placeholder="Position" {...form.register(`persons.${i}.position`)} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove person ${i + 1}`} onClick={() => persons.remove(i)}>
                <Trash2Icon />
              </Button>
              {errors.persons?.[i]?.name ? <p className="text-xs text-destructive sm:col-span-12">{errors.persons[i]?.name?.message}</p> : null}
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => persons.append({ name: "", email: "", phone: "", position: "", isPrimary: persons.fields.length === 0 })}
          >
            <PlusIcon />
            Add person
          </Button>
        </div>
      </FieldSet>

      <Field>
        <FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea id="notes" rows={2} {...form.register("notes")} />
      </Field>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : `Save ${label.toLowerCase()}`}
      </Button>
    </form>
  );
}

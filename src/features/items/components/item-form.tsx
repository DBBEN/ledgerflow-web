"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ImageIcon, PlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { createClient } from "@/lib/supabase/client";
import { attachmentPath } from "@/features/attachments/schemas";
import { ProcessDialog } from "@/features/inventory/processes/components/process-dialog";
import { COST_BASIS_LABELS, type CostBasis } from "@/features/inventory/processes/schemas";
import { addUnit, createIncomeAccount, saveItem } from "../actions";
import { itemSchema, type ItemInput } from "../schemas";
import type { ItemFormLookups } from "../queries";

const NONE = "none";
const ADD_UNIT = "__add_unit__";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Lookups = Omit<ItemFormLookups, "incomeAccounts"> & { incomeAccounts: ItemFormLookups["incomeAccounts"] };

export function ItemForm({
  orgSlug,
  organizationId,
  itemId,
  defaultValues,
  imageUrl,
  lookups,
  canManageProcesses,
}: {
  orgSlug: string;
  organizationId: string;
  itemId?: string;
  defaultValues: ItemInput;
  imageUrl: string | null;
  lookups: Lookups;
  canManageProcesses: boolean;
}) {
  const form = useForm<ItemInput>({ resolver: zodResolver(itemSchema), defaultValues });
  const { errors } = form.formState;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [units, setUnits] = useState(lookups.units);
  const [incomeAccounts, setIncomeAccounts] = useState(lookups.incomeAccounts);
  const [processes, setProcesses] = useState(lookups.processes);
  const [preview, setPreview] = useState<string | null>(imageUrl);
  const [uploading, setUploading] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const [newUnit, setNewUnit] = useState<string | null>(null);
  const [newAccount, setNewAccount] = useState<{ name: string; parentId: string } | null>(null);

  const [kind, trackInventory, canSell, canPurchase, canMake] = useWatch({
    control: form.control,
    name: ["kind", "trackInventory", "canSell", "canPurchase", "canMake"],
  });
  const tracked = kind === "goods" && trackInventory;
  const accountLabel = (a: { id: string; code: string; name: string; parent_id: string | null }) => {
    const parent = a.parent_id ? incomeAccounts.find((p) => p.id === a.parent_id) : null;
    return parent ? `${a.code} · ${parent.name} › ${a.name}` : `${a.code} · ${a.name}`;
  };

  const uploadImage = async (file: File | undefined) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return toast.error("Use a JPG, PNG or WebP image");
    if (file.size > 10 * 1024 * 1024) return toast.error("The image is larger than 10 MB");
    setUploading(true);
    const path = attachmentPath(organizationId, "items", file.name, crypto.randomUUID());
    const { error: uploadError } = await createClient().storage.from("attachments").upload(path, file, { contentType: file.type });
    setUploading(false);
    if (imageInput.current) imageInput.current.value = "";
    if (uploadError) return toast.error("The image could not be uploaded");
    form.setValue("imagePath", path, { shouldDirty: true });
    setPreview(URL.createObjectURL(file));
  };

  const check = (name: "canSell" | "canPurchase" | "canMake" | "trackInventory" | "showInPos", label: string, hint?: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <div className="flex items-start gap-2">
          <Checkbox id={name} checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} className="mt-0.5" />
          <div className="grid gap-0.5">
            <Label htmlFor={name}>{label}</Label>
            {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
          </div>
        </div>
      )}
    />
  );

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((values) =>
        startTransition(async () => {
          setError(null);
          const result = await saveItem(orgSlug, itemId ?? null, values);
          if (result && !result.ok) setError(result.error);
        }),
      )}
    >
      <FormError message={error} />
      <Card>
        <CardContent className="grid gap-6 pt-6 md:grid-cols-[9rem_1fr]">
          <div className="grid content-start gap-2">
            <button
              type="button"
              onClick={() => imageInput.current?.click()}
              className="flex aspect-square w-36 items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/40 text-muted-foreground hover:bg-muted"
              aria-label="Item image"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage */}
              {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <ImageIcon className="size-8" />}
            </button>
            <input ref={imageInput} type="file" accept={IMAGE_TYPES.join(",")} className="sr-only" aria-label="Upload item image" onChange={(e) => void uploadImage(e.target.files?.[0])} />
            <div className="flex gap-1">
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => imageInput.current?.click()}>
                {uploading ? "Uploading…" : preview ? "Change" : "Add image"}
              </Button>
              {preview ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove image"
                  onClick={() => {
                    form.setValue("imagePath", "", { shouldDirty: true });
                    setPreview(null);
                  }}
                >
                  <XIcon />
                </Button>
              ) : null}
            </div>
          </div>

          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field data-invalid={!!errors.name} className="sm:col-span-2">
                <FieldLabel htmlFor="item-name">Name</FieldLabel>
                <Input id="item-name" {...form.register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="sku">SKU</FieldLabel>
                <Input id="sku" {...form.register("sku")} />
              </Field>
            </div>
            <Field className="sm:max-w-xs">
              <FieldLabel htmlFor="barcode">Barcode</FieldLabel>
              <Input id="barcode" placeholder="Scan or type" {...form.register("barcode")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="kind">Type</FieldLabel>
                <Controller
                  control={form.control}
                  name="kind"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="kind" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="goods">Goods</SelectItem>
                        <SelectItem value="service">Service</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="unit">Unit</FieldLabel>
                {newUnit === null ? (
                  <Controller
                    control={form.control}
                    name="unit"
                    render={({ field }) => (
                      <Select value={field.value || NONE} onValueChange={(v) => (v === ADD_UNIT ? setNewUnit("") : field.onChange(v === NONE ? "" : v))}>
                        <SelectTrigger id="unit" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>No unit</SelectItem>
                          {units.map((u) => (
                            <SelectItem key={u.code} value={u.code}>
                              {u.code} · {u.name}
                            </SelectItem>
                          ))}
                          {field.value && !units.some((u) => u.code === field.value) ? <SelectItem value={field.value}>{field.value}</SelectItem> : null}
                          <SelectItem value={ADD_UNIT}>+ Add a unit…</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                ) : (
                  <div className="flex gap-1">
                    <Input aria-label="New unit" placeholder="spool" autoFocus value={newUnit} onChange={(e) => setNewUnit(e.target.value)} />
                    <Button
                      type="button"
                      size="sm"
                      onClick={async () => {
                        const result = await addUnit(orgSlug, { code: newUnit, name: newUnit });
                        if (!result.ok) return toast.error(result.error);
                        if (!units.some((u) => u.code === result.data)) setUnits((u) => [...u, { code: result.data, name: result.data }]);
                        form.setValue("unit", result.data, { shouldDirty: true });
                        setNewUnit(null);
                      }}
                    >
                      Add
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Cancel new unit" onClick={() => setNewUnit(null)}>
                      <XIcon />
                    </Button>
                  </div>
                )}
              </Field>
              <div className="flex items-end pb-2">
                {kind === "goods" ? check("trackInventory", "Track inventory", "Keep stock on hand and cost of goods sold") : null}
              </div>
            </div>
            <Field data-invalid={!!errors.canSell}>
              <FieldLabel>This item is</FieldLabel>
              <div className="flex flex-wrap gap-6">
                {check("canSell", "Sold")}
                {check("canPurchase", "Purchased")}
                {check("canMake", "Made", "Produced with a BOM")}
              </div>
              <FieldError errors={[errors.canSell]} />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {canSell ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sales information</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field data-invalid={!!errors.salesPrice}>
                  <FieldLabel htmlFor="salesPrice">Selling price</FieldLabel>
                  <Input id="salesPrice" inputMode="decimal" {...form.register("salesPrice")} />
                  <FieldError errors={[errors.salesPrice]} />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="salesAccountId">Income account</FieldLabel>
                  {newAccount === null ? (
                    <div className="flex gap-1">
                      <Controller
                        control={form.control}
                        name="salesAccountId"
                        render={({ field }) => (
                          <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                            <SelectTrigger id="salesAccountId" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>Default sales account</SelectItem>
                              {incomeAccounts.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {accountLabel(a)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                      <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setNewAccount({ name: "", parentId: lookups.defaultSalesAccountId })}>
                        <PlusIcon />
                        New
                      </Button>
                    </div>
                  ) : (
                    <div className="grid gap-2 rounded-md border p-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input aria-label="New income account name" placeholder="Printed parts" autoFocus value={newAccount.name} onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })} />
                        <Select value={newAccount.parentId || NONE} onValueChange={(v) => setNewAccount({ ...newAccount, parentId: v === NONE ? "" : v })}>
                          <SelectTrigger aria-label="Under" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>Its own account</SelectItem>
                            {incomeAccounts.filter((a) => !a.parent_id).map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                Under {a.code} · {a.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={async () => {
                            const result = await createIncomeAccount(orgSlug, newAccount);
                            if (!result.ok) return toast.error(result.error);
                            setIncomeAccounts((list) => [...list, { ...result.data, parent_id: newAccount.parentId || null, system_key: null }]);
                            form.setValue("salesAccountId", result.data.id, { shouldDirty: true });
                            setNewAccount(null);
                            toast.success(`Account ${result.data.code} created`);
                          }}
                        >
                          Create account
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setNewAccount(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </Field>
              </div>
              {lookups.isVat ? (
                <Field>
                  <FieldLabel htmlFor="salesTaxCodeId">Sales tax</FieldLabel>
                  <TaxSelect id="salesTaxCodeId" control={form.control} name="salesTaxCodeId" codes={lookups.salesVatCodes} />
                </Field>
              ) : null}
              <Field>
                <FieldLabel htmlFor="description">Description on sales documents</FieldLabel>
                <Textarea id="description" rows={2} {...form.register("description")} />
              </Field>
              {check("showInPos", "Show in point of sale", "Offer this item on the POS screen")}
            </FieldGroup>
          </CardContent>
        </Card>
      ) : null}

      {canPurchase ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Purchase information</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field data-invalid={!!errors.purchasePrice}>
                  <FieldLabel htmlFor="purchasePrice">Cost price</FieldLabel>
                  <Input id="purchasePrice" inputMode="decimal" {...form.register("purchasePrice")} />
                  <FieldError errors={[errors.purchasePrice]} />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="purchaseAccountId">Purchase account</FieldLabel>
                  {tracked ? (
                    <p className="py-2 text-sm text-muted-foreground">Inventory (tracked items are bought into stock)</p>
                  ) : (
                    <Controller
                      control={form.control}
                      name="purchaseAccountId"
                      render={({ field }) => (
                        <Combobox
                          ariaLabel="Purchase account"
                          value={field.value}
                          onChange={field.onChange}
                          placeholder="Choose on each document"
                          options={lookups.purchaseAccounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))}
                        />
                      )}
                    />
                  )}
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {lookups.isVat ? (
                  <Field>
                    <FieldLabel htmlFor="purchaseTaxCodeId">Purchase tax</FieldLabel>
                    <TaxSelect id="purchaseTaxCodeId" control={form.control} name="purchaseTaxCodeId" codes={lookups.purchaseVatCodes} />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel>Preferred vendor</FieldLabel>
                  <Controller
                    control={form.control}
                    name="preferredVendorId"
                    render={({ field }) => (
                      <Combobox
                        ariaLabel="Preferred vendor"
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="None"
                        options={lookups.vendors.map((v) => ({ value: v.id, label: v.name }))}
                      />
                    )}
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="purchaseDescription">Description on purchase documents</FieldLabel>
                <Textarea id="purchaseDescription" rows={2} {...form.register("purchaseDescription")} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      ) : null}

      {canMake ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Manufacturing</CardTitle>
            <CardDescription>The processes used to make this item. Quantities and materials go in its BOM.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {processes.length ? (
              <Controller
                control={form.control}
                name="processIds"
                render={({ field }) => (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {processes.map((p) => (
                      <div key={p.id} className="flex items-start gap-2">
                        <Checkbox
                          id={`process-${p.id}`}
                          checked={field.value.includes(p.id)}
                          onCheckedChange={(c) => field.onChange(c === true ? [...field.value, p.id] : field.value.filter((v) => v !== p.id))}
                          className="mt-0.5"
                        />
                        <Label htmlFor={`process-${p.id}`} className="grid gap-0.5 font-normal">
                          <span className="font-medium">{p.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {COST_BASIS_LABELS[p.cost_basis as CostBasis]}: {p.rate}
                            {p.cost_basis === "per_unit" && p.unit ? ` per ${p.unit}` : ""}
                          </span>
                        </Label>
                      </div>
                    ))}
                  </div>
                )}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No processes yet.</p>
            )}
            {canManageProcesses ? (
              <ProcessDialog
                orgSlug={orgSlug}
                onSaved={(p) => {
                  setProcesses((list) => [...list, p]);
                  form.setValue("processIds", [...form.getValues("processIds"), p.id], { shouldDirty: true });
                }}
                trigger={
                  <Button type="button" variant="outline" size="sm">
                    <PlusIcon />
                    Add a process
                  </Button>
                }
              />
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending || uploading}>
          {pending ? "Saving…" : "Save item"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <Link href={`/o/${orgSlug}/inventory/items`}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}

function TaxSelect({
  id,
  control,
  name,
  codes,
}: {
  id: string;
  control: ReturnType<typeof useForm<ItemInput>>["control"];
  name: "salesTaxCodeId" | "purchaseTaxCodeId";
  codes: { id: string; description: string }[];
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Choose on each document</SelectItem>
            {codes.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.description}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

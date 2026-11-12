"use client";

import { useRef, useState, useTransition } from "react";
import { PencilIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { createClient } from "@/lib/supabase/client";
import { savePaymentMethod } from "../actions";
import { PAYMENT_METHOD_KINDS, QR_MAX_BYTES, QR_TYPES, qrPath, type PaymentMethodInput } from "../schemas";

export function PaymentMethodDialog({
  orgSlug,
  organizationId,
  methodId,
  initial,
  qrUrl,
  accounts,
}: {
  orgSlug: string;
  organizationId: string;
  methodId?: string;
  initial: PaymentMethodInput;
  qrUrl?: string | null;
  accounts: { id: string; code: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [preview, setPreview] = useState<string | null>(qrUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof PaymentMethodInput>(key: K, value: PaymentMethodInput[K]) => setValues((v) => ({ ...v, [key]: value }));

  const uploadQr = async (f: File | undefined) => {
    if (!f) return;
    if (!(QR_TYPES as readonly string[]).includes(f.type)) return toast.error("Use a PNG, JPG or WebP image");
    if (f.size > QR_MAX_BYTES) return toast.error("The QR image must be 2 MB or less");
    const path = qrPath(organizationId, f.name, crypto.randomUUID());
    const { error: uploadError } = await createClient().storage.from("attachments").upload(path, f, { contentType: f.type });
    if (uploadError) return toast.error("The image could not be uploaded");
    set("qrPath", path);
    setPreview(URL.createObjectURL(f));
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {methodId ? (
          <Button variant="ghost" size="sm">
            <PencilIcon />
            Edit
          </Button>
        ) : (
          <Button>
            <PlusIcon />
            Add payment method
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{methodId ? "Edit payment method" : "Add a payment method"}</DialogTitle>
          <DialogDescription>Customers see these details when they pay from their portal link.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              setError(null);
              const result = await savePaymentMethod(orgSlug, methodId ?? null, values, initial.qrPath || null);
              if (!result.ok) return setError(result.error);
              toast.success("Payment method saved");
              setOpen(false);
            });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="pm-kind">Kind</FieldLabel>
              <Select value={values.kind} onValueChange={(v) => set("kind", v as PaymentMethodInput["kind"])}>
                <SelectTrigger id="pm-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHOD_KINDS.map((k) => (
                    <SelectItem key={k.kind} value={k.kind}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="pm-name">Name</FieldLabel>
              <Input id="pm-name" placeholder="BPI Savings" value={values.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="pm-account-name">Account name</FieldLabel>
              <Input id="pm-account-name" value={values.accountName} onChange={(e) => set("accountName", e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="pm-account-number">{values.kind === "e_wallet" ? "Mobile number" : "Account number"}</FieldLabel>
              <Input id="pm-account-number" value={values.accountNumber} onChange={(e) => set("accountNumber", e.target.value)} />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="pm-instructions">Instructions</FieldLabel>
            <Textarea id="pm-instructions" rows={2} placeholder="e.g. Put the invoice number in the remarks." value={values.instructions} onChange={(e) => set("instructions", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel>QR code</FieldLabel>
            <div className="flex items-center gap-3">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview or a signed URL
                <img src={preview} alt="QR code" className="size-24 rounded-md border bg-white object-contain p-1" />
              ) : null}
              <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>
                {preview ? "Replace image" : "Upload image"}
              </Button>
              {preview ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => { set("qrPath", ""); setPreview(null); }}>
                  Remove
                </Button>
              ) : null}
              <input ref={file} type="file" className="sr-only" accept={QR_TYPES.join(",")} aria-label="QR code image" onChange={(e) => void uploadQr(e.target.files?.[0])} />
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="pm-deposit">Record payments in</FieldLabel>
            <Select value={values.depositAccountId || undefined} onValueChange={(v) => set("depositAccountId", v)}>
              <SelectTrigger id="pm-deposit" className="w-full">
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
            <FieldDescription>When you confirm a payment a customer reported, it is recorded in this account.</FieldDescription>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={values.isActive} onCheckedChange={(v) => set("isActive", v === true)} />
            Show to customers
          </label>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

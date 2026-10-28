"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { updateCertificate } from "../actions";

export function CertificateDialog({
  orgSlug,
  certificate,
}: {
  orgSlug: string;
  certificate: { id: string; label: string; status: string; certificate_no: string | null; received_date: string | null; notes: string | null };
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({
    received: true,
    certificateNo: certificate.certificate_no ?? "",
    receivedDate: certificate.received_date ?? new Date().toISOString().slice(0, 10),
    notes: certificate.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={certificate.status === "expected" ? "outline" : "ghost"} size="sm">
          {certificate.status === "expected" ? "Mark received" : "Edit"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>BIR Form 2307</DialogTitle>
          <DialogDescription>{certificate.label}</DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={values.received} onCheckedChange={(v) => setValues((s) => ({ ...s, received: v === true }))} />
          Certificate received
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="certificateNo">Certificate / reference no.</FieldLabel>
            <Input id="certificateNo" value={values.certificateNo} onChange={(e) => setValues((s) => ({ ...s, certificateNo: e.target.value }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="receivedDate">Date received</FieldLabel>
            <Input id="receivedDate" type="date" value={values.receivedDate} onChange={(e) => setValues((s) => ({ ...s, receivedDate: e.target.value }))} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="certificateNotes">Notes</FieldLabel>
          <Textarea id="certificateNotes" rows={2} value={values.notes} onChange={(e) => setValues((s) => ({ ...s, notes: e.target.value }))} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const result = await updateCertificate(orgSlug, certificate.id, values);
                if (!result.ok) return setError(result.error);
                toast.success("Certificate updated");
                setOpen(false);
              })
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

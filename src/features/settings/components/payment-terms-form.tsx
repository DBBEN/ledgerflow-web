"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addPaymentTerm, setDefaultPaymentTerm, setPaymentTermActive } from "../payment-terms";

export function AddPaymentTermForm({ orgSlug }: { orgSlug: string }) {
  const [values, setValues] = useState({ name: "", kind: "net_days", days: "30" });
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await addPaymentTerm(orgSlug, values);
          if (result.ok) {
            toast.success("Payment term added");
            setValues({ name: "", kind: "net_days", days: "30" });
          } else toast.error(result.error);
        });
      }}
    >
      <Input aria-label="Name" placeholder="e.g. Net 45" className="w-44" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} />
      <Select value={values.kind} onValueChange={(kind) => setValues((v) => ({ ...v, kind }))}>
        <SelectTrigger className="w-48" aria-label="Kind">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="net_days">Days after invoice</SelectItem>
          <SelectItem value="end_of_month">Days after month end</SelectItem>
          <SelectItem value="due_on_receipt">Due on receipt</SelectItem>
        </SelectContent>
      </Select>
      {values.kind !== "due_on_receipt" ? (
        <Input aria-label="Days" type="number" min={0} max={365} className="w-24" value={values.days} onChange={(e) => setValues((v) => ({ ...v, days: e.target.value }))} />
      ) : null}
      <Button type="submit" disabled={pending}>
        Add
      </Button>
    </form>
  );
}

export function PaymentTermActions({ orgSlug, termId, isDefault, isActive }: { orgSlug: string; termId: string; isDefault: boolean; isActive: boolean }) {
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, message: string) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) toast.success(message);
      else toast.error(result.error ?? "Something went wrong.");
    });
  return (
    <div className="flex justify-end gap-1">
      {!isDefault && isActive ? (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setDefaultPaymentTerm(orgSlug, termId), "Default updated")}>
          Make default
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setPaymentTermActive(orgSlug, termId, !isActive), isActive ? "Archived" : "Restored")}>
        {isActive ? "Archive" : "Restore"}
      </Button>
    </div>
  );
}

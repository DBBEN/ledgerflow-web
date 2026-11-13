"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { saveRegister } from "../actions";
import type { RegisterInput } from "../schemas";

const NONE = "none";
type Option = { id: string; label: string };

export function RegisterDialog({
  orgSlug,
  registerId,
  defaultValues,
  warehouses,
  cashAccounts,
  moneyAccounts,
  trigger,
}: {
  orgSlug: string;
  registerId?: string;
  defaultValues: RegisterInput;
  warehouses: Option[];
  cashAccounts: Option[];
  moneyAccounts: Option[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<RegisterInput>) => setValue((v) => ({ ...v, ...patch }));
  const select = (key: "warehouseId" | "cashAccountId" | "cardAccountId", label: string, options: Option[], optional?: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`reg-${key}`}>{label}</Label>
      <Select value={value[key] || (optional ? NONE : undefined)} onValueChange={(v) => set({ [key]: v === NONE ? "" : v })}>
        <SelectTrigger id={`reg-${key}`} className="w-full">
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          {optional ? <SelectItem value={NONE}>{optional}</SelectItem> : null}
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValue(defaultValues);
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{registerId ? "Edit register" : "New register"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError message={error} />
          <div className="grid gap-1.5">
            <Label htmlFor="reg-name">Name</Label>
            <Input id="reg-name" placeholder="Front counter" value={value.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          {select("warehouseId", "Sells stock from", warehouses)}
          <div className="grid gap-4 sm:grid-cols-2">
            {select("cashAccountId", "Cash drawer account", cashAccounts)}
            {select("cardAccountId", "Card payments go to", moneyAccounts, "No card payments")}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="reg-footer">Receipt footer</Label>
            <Textarea id="reg-footer" rows={2} placeholder="Thank you! No returns after 7 days." value={value.receiptFooter} onChange={(e) => set({ receiptFooter: e.target.value })} />
          </div>
          {registerId ? (
            <div className="flex items-center gap-2">
              <Checkbox id="reg-active" checked={value.isActive} onCheckedChange={(c) => set({ isActive: c === true })} />
              <Label htmlFor="reg-active">Active</Label>
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">GCash, Maya and bank payments use your payment methods (Settings › Payment methods).</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await saveRegister(orgSlug, registerId ?? null, value);
                if (!result.ok) return setError(result.error);
                toast.success(registerId ? "Register saved" : "Register added");
                setOpen(false);
              })
            }
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

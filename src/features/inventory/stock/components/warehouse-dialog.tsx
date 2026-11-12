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
import { saveWarehouse } from "../actions";
import type { WarehouseInput } from "../schemas";

const NONE = "none";

export function WarehouseDialog({
  orgSlug,
  warehouseId,
  defaultValues,
  parents,
  trigger,
}: {
  orgSlug: string;
  warehouseId?: string;
  defaultValues: WarehouseInput;
  parents: { id: string; name: string }[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<WarehouseInput>) => setValue((v) => ({ ...v, ...patch }));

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
          <DialogTitle>{warehouseId ? "Edit warehouse" : "New warehouse or location"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <div className="grid gap-1.5">
              <Label htmlFor="wh-code">Code</Label>
              <Input id="wh-code" placeholder="QC" value={value.code} onChange={(e) => set({ code: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="wh-name">Name</Label>
              <Input id="wh-name" placeholder="Quezon City store" value={value.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wh-parent">Inside</Label>
            <Select value={value.parentId || NONE} onValueChange={(v) => set({ parentId: v === NONE ? "" : v, isDefault: v === NONE ? value.isDefault : false })}>
              <SelectTrigger id="wh-parent" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nothing (a warehouse)</SelectItem>
                {parents.filter((p) => p.id !== warehouseId).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    A location in {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wh-address">Address</Label>
            <Textarea id="wh-address" rows={2} value={value.address} onChange={(e) => set({ address: e.target.value })} />
          </div>
          {!value.parentId ? (
            <div className="flex items-center gap-2">
              <Checkbox id="wh-default" checked={value.isDefault} onCheckedChange={(c) => set({ isDefault: c === true })} />
              <Label htmlFor="wh-default">Default warehouse for sales and purchases</Label>
            </div>
          ) : null}
          {warehouseId ? (
            <div className="flex items-center gap-2">
              <Checkbox id="wh-active" checked={value.isActive} onCheckedChange={(c) => set({ isActive: c === true })} />
              <Label htmlFor="wh-active">Active</Label>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await saveWarehouse(orgSlug, warehouseId ?? null, value);
                if (!result.ok) return setError(result.error);
                toast.success(warehouseId ? "Warehouse saved" : "Warehouse added");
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

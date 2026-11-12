"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { saveFleetAsset } from "../actions";
import { FLEET_STATUS_LABELS, type FleetAssetInput, type FleetStatus } from "../schemas";

const NONE = "none";

export function FleetAssetDialog({
  orgSlug,
  assetId,
  defaultValues,
  processes,
  trigger,
}: {
  orgSlug: string;
  assetId?: string;
  defaultValues: FleetAssetInput;
  processes: { id: string; name: string }[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const vehicle = value.kind === "vehicle";
  const set = (patch: Partial<FleetAssetInput>) => setValue((v) => ({ ...v, ...patch }));
  const text = (key: "name" | "plateNumber" | "driverName" | "capacity" | "hourlyRate", label: string, placeholder?: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`fleet-${key}`}>{label}</Label>
      <Input id={`fleet-${key}`} placeholder={placeholder} value={value[key]} onChange={(e) => set({ [key]: e.target.value })} />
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
          <DialogTitle>{assetId ? `Edit ${vehicle ? "vehicle" : "machine"}` : `New ${vehicle ? "vehicle" : "machine"}`}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            {text("name", "Name", vehicle ? "L300 van" : "CNC router 1")}
            <div className="grid gap-1.5">
              <Label htmlFor="fleet-status">Status</Label>
              <Select value={value.status} onValueChange={(v) => set({ status: v as FleetStatus })}>
                <SelectTrigger id="fleet-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(FLEET_STATUS_LABELS) as FleetStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {FLEET_STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {vehicle ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {text("plateNumber", "Plate number", "NBC 1234")}
              {text("driverName", "Driver")}
              {text("capacity", "Capacity", "1 ton, 20 boxes")}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="fleet-process">Process it runs</Label>
                <Select value={value.processId || NONE} onValueChange={(v) => set({ processId: v === NONE ? "" : v })}>
                  <SelectTrigger id="fleet-process" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {processes.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {text("hourlyRate", "Hourly rate", "Uses the process rate if empty")}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="fleet-notes">Notes</Label>
            <Textarea id="fleet-notes" rows={2} value={value.notes} onChange={(e) => set({ notes: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await saveFleetAsset(orgSlug, assetId ?? null, value);
                if (!result.ok) return setError(result.error);
                toast.success(assetId ? "Saved" : vehicle ? "Vehicle added" : "Machine added");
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

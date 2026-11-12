"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { saveInventorySettings } from "../actions";
import { COSTING_LABELS, type InventorySettingsInput } from "../schemas";

export function InventorySettingsForm({ orgSlug, initial, locked }: { orgSlug: string; initial: InventorySettingsInput; locked: boolean }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="grid max-w-lg gap-5">
      <FormError message={error} />
      <div className="grid gap-1.5">
        <Label htmlFor="costing">Costing method</Label>
        <Select disabled={locked} value={value.costingMethod} onValueChange={(v) => setValue({ ...value, costingMethod: v as InventorySettingsInput["costingMethod"] })}>
          <SelectTrigger id="costing" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(COSTING_LABELS) as (keyof typeof COSTING_LABELS)[]).map((k) => (
              <SelectItem key={k} value={k}>
                {COSTING_LABELS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {locked
            ? "Fixed: stock has already moved with this method."
            : "Weighted average spreads the cost of everything on hand; FIFO costs sales from the oldest stock first. It can't change once stock moves."}
        </p>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="negative"
          className="mt-0.5"
          checked={value.allowNegativeStock}
          onCheckedChange={(c) => setValue({ ...value, allowNegativeStock: c === true })}
        />
        <div className="grid gap-0.5">
          <Label htmlFor="negative">Allow selling more than is on hand</Label>
          <p className="text-sm text-muted-foreground">Stock goes below zero and is costed at the last known cost until it is bought or counted.</p>
        </div>
      </div>
      <div>
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await saveInventorySettings(orgSlug, value);
              if (!result.ok) return setError(result.error);
              toast.success("Inventory settings saved");
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

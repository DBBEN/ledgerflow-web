"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { COST_BASIS_LABELS, type CostBasis, type ProcessInput } from "../schemas";

// The process fields, shared by the Processes page dialog and "Add process" on the item form.
export function ProcessFields({
  value,
  onChange,
  idPrefix,
  errors,
}: {
  value: ProcessInput;
  onChange: (patch: Partial<ProcessInput>) => void;
  idPrefix: string;
  errors?: Partial<Record<keyof ProcessInput, string>>;
}) {
  const rateLabel = value.costBasis === "per_hour" ? "Rate per hour" : value.costBasis === "per_unit" ? "Rate per unit" : "Cost per run";
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Process name</Label>
        <Input id={`${idPrefix}-name`} placeholder="3D printing, CNC cutting" value={value.name} onChange={(e) => onChange({ name: e.target.value })} />
        {errors?.name ? <p className="text-sm text-destructive">{errors.name}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-basis`}>Cost</Label>
          <Select value={value.costBasis} onValueChange={(v) => onChange({ costBasis: v as CostBasis })}>
            <SelectTrigger id={`${idPrefix}-basis`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(COST_BASIS_LABELS) as CostBasis[]).map((b) => (
                <SelectItem key={b} value={b}>
                  {COST_BASIS_LABELS[b]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-rate`}>{rateLabel}</Label>
          <Input id={`${idPrefix}-rate`} inputMode="decimal" value={value.rate} onChange={(e) => onChange({ rate: e.target.value })} />
          {errors?.rate ? <p className="text-sm text-destructive">{errors.rate}</p> : null}
        </div>
        {value.costBasis === "per_unit" ? (
          <div className="grid gap-1.5">
            <Label htmlFor={`${idPrefix}-unit`}>Material unit</Label>
            <Input id={`${idPrefix}-unit`} placeholder="g, m, sheet" value={value.unit} onChange={(e) => onChange({ unit: e.target.value })} />
            {errors?.unit ? <p className="text-sm text-destructive">{errors.unit}</p> : null}
          </div>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-description`}>Description</Label>
        <Textarea id={`${idPrefix}-description`} rows={2} value={value.description} onChange={(e) => onChange({ description: e.target.value })} />
      </div>
    </div>
  );
}

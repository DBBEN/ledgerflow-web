"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/shared/combobox";
import { formatMoney, isMoneyString, toDecimal } from "@/lib/money";
import type { ProductionLookups } from "../queries";
import type { ComponentInput, OperationInput } from "../schemas";

const NONE = "none";

// Materials (items and quantities) and process steps (process, machine, hours or units), with
// cost estimates: materials at their average cost in `warehouseId`, steps at their rates.
export function MaterialsAndSteps({
  lookups,
  components,
  operations,
  onComponents,
  onOperations,
  excludeItemId,
  warehouseId,
  currency,
  materialsLabel = "Materials",
  stepsLabel = "Process steps",
}: {
  lookups: Pick<ProductionLookups, "items" | "processes" | "machines" | "stock">;
  components: ComponentInput[];
  operations: OperationInput[];
  onComponents: (v: ComponentInput[]) => void;
  onOperations: (v: OperationInput[]) => void;
  excludeItemId?: string;
  warehouseId?: string;
  currency: string;
  materialsLabel?: string;
  stepsLabel?: string;
}) {
  const valid = (v: string) => isMoneyString(v, 6);
  const unitOf = (id: string) => lookups.items.find((i) => i.id === id)?.unit ?? "";
  const processOf = (id: string) => lookups.processes.find((p) => p.id === id);
  const machineRate = (id: string) => lookups.machines.find((m) => m.id === id)?.hourly_rate ?? null;
  const stepRate = (o: OperationInput) => {
    const p = processOf(o.processId);
    if (!p) return null;
    return p.cost_basis === "per_hour" && o.machineId && machineRate(o.machineId) ? machineRate(o.machineId)! : p.rate;
  };
  const stepCost = (o: OperationInput) => {
    const rate = stepRate(o);
    const p = processOf(o.processId);
    if (!rate || !p) return null;
    if (p.cost_basis === "fixed") return toDecimal(rate);
    return valid(o.quantity) ? toDecimal(o.quantity).times(rate) : null;
  };
  const materialCost = (c: ComponentInput) => {
    const avg = warehouseId ? lookups.stock[`${c.itemId}:${warehouseId}`]?.averageCost : null;
    return avg && valid(c.quantity) ? toDecimal(c.quantity).times(avg) : null;
  };
  const sum = (values: (ReturnType<typeof toDecimal> | null)[]) => values.reduce<ReturnType<typeof toDecimal>>((s, v) => (v ? s.plus(v) : s), toDecimal(0));
  const setComponent = (i: number, patch: Partial<ComponentInput>) => onComponents(components.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const setOperation = (i: number, patch: Partial<OperationInput>) => onOperations(operations.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const materialsTotal = sum(components.map(materialCost));
  const stepsTotal = sum(operations.map(stepCost));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{materialsLabel}</CardTitle>
          {warehouseId ? <CardDescription>Estimated at the average cost in the materials warehouse: {formatMoney(materialsTotal, currency)}</CardDescription> : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {components.map((c, i) => {
            const have = warehouseId && c.itemId ? lookups.stock[`${c.itemId}:${warehouseId}`]?.quantity : null;
            return (
              <div key={i} className="grid items-start gap-2 sm:grid-cols-[1fr_9rem_auto]">
                <div className="grid gap-1">
                  <Combobox
                    ariaLabel={`Material ${i + 1}`}
                    value={c.itemId}
                    onChange={(v) => setComponent(i, { itemId: v })}
                    placeholder="Choose a material…"
                    options={lookups.items.filter((it) => it.id !== excludeItemId).map((it) => ({ value: it.id, label: it.name, hint: it.sku ?? undefined }))}
                  />
                  {warehouseId && c.itemId ? (
                    <p className="text-xs text-muted-foreground">
                      On hand: {have ? toDecimal(have).toString() : "0"} {unitOf(c.itemId)}
                    </p>
                  ) : null}
                </div>
                <Input aria-label={`Quantity of material ${i + 1}`} inputMode="decimal" value={c.quantity} onChange={(e) => setComponent(i, { quantity: e.target.value })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove material ${i + 1}`} onClick={() => onComponents(components.filter((_, j) => j !== i))}>
                  <Trash2Icon />
                </Button>
              </div>
            );
          })}
          <Button type="button" variant="outline" size="sm" onClick={() => onComponents([...components, { itemId: "", quantity: "1" }])}>
            <PlusIcon />
            Add material
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{stepsLabel}</CardTitle>
          <CardDescription>Hours for per-hour processes, material units for per-unit ones. Estimated: {formatMoney(stepsTotal, currency)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {operations.map((o, i) => {
            const p = processOf(o.processId);
            const cost = stepCost(o);
            return (
              <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_12rem_7rem_7rem_auto]">
                <Select value={o.processId || undefined} onValueChange={(v) => setOperation(i, { processId: v, machineId: "" })}>
                  <SelectTrigger aria-label={`Process ${i + 1}`} className="w-full">
                    <SelectValue placeholder="Choose a process…" />
                  </SelectTrigger>
                  <SelectContent>
                    {lookups.processes.map((pr) => (
                      <SelectItem key={pr.id} value={pr.id}>
                        {pr.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={o.machineId || NONE} onValueChange={(v) => setOperation(i, { machineId: v === NONE ? "" : v })}>
                  <SelectTrigger aria-label={`Machine for step ${i + 1}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No machine</SelectItem>
                    {lookups.machines.filter((m) => !m.process_id || m.process_id === o.processId).map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                        {m.status === "maintenance" ? " (maintenance)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {p?.cost_basis === "fixed" ? (
                  <span className="text-sm text-muted-foreground">Once</span>
                ) : (
                  <Input
                    aria-label={`${p?.cost_basis === "per_unit" ? `Units (${p.unit})` : "Hours"} for step ${i + 1}`}
                    inputMode="decimal"
                    value={o.quantity}
                    onChange={(e) => setOperation(i, { quantity: e.target.value })}
                  />
                )}
                <span className="text-right text-sm text-muted-foreground">{cost ? formatMoney(cost, currency) : "—"}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove step ${i + 1}`} onClick={() => onOperations(operations.filter((_, j) => j !== i))}>
                  <Trash2Icon />
                </Button>
              </div>
            );
          })}
          <Button type="button" variant="outline" size="sm" onClick={() => onOperations([...operations, { processId: "", machineId: "", quantity: "1" }])}>
            <PlusIcon />
            Add step
          </Button>
        </CardContent>
      </Card>
      {warehouseId ? (
        <p className="text-right text-sm">
          Estimated cost: <span className="font-semibold">{formatMoney(materialsTotal.plus(stepsTotal), currency)}</span>
        </p>
      ) : null}
    </>
  );
}

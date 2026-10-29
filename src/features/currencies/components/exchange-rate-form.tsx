"use client";

import { useState, useTransition } from "react";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { deleteExchangeRate, saveExchangeRate } from "../actions";

export function AddExchangeRateForm({
  orgSlug,
  currencies,
  baseCurrency,
  today,
}: {
  orgSlug: string;
  currencies: { code: string; name: string }[];
  baseCurrency: string;
  today: string;
}) {
  const [values, setValues] = useState({ currencyCode: currencies[0]?.code ?? "", rateDate: today, rate: "" });
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveExchangeRate(orgSlug, values);
          if (result.ok) {
            toast.success("Rate saved");
            setValues((v) => ({ ...v, rate: "" }));
          } else toast.error(result.error);
        });
      }}
    >
      <Select value={values.currencyCode} onValueChange={(currencyCode) => setValues((v) => ({ ...v, currencyCode }))}>
        <SelectTrigger className="w-44" aria-label="Currency">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {currencies.map((c) => (
            <SelectItem key={c.code} value={c.code}>
              {c.code} · {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input aria-label="Date" type="date" className="w-40" value={values.rateDate} onChange={(e) => setValues((v) => ({ ...v, rateDate: e.target.value }))} />
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        1 {values.currencyCode} =
        <Input
          aria-label="Rate"
          inputMode="decimal"
          placeholder="56.25"
          className="w-28 text-right tabular-nums"
          value={values.rate}
          onChange={(e) => setValues((v) => ({ ...v, rate: e.target.value }))}
        />
        {baseCurrency}
      </div>
      <Button type="submit" disabled={pending}>
        Save rate
      </Button>
    </form>
  );
}

export function DeleteExchangeRateButton({ orgSlug, rateId }: { orgSlug: string; rateId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Delete rate"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await deleteExchangeRate(orgSlug, rateId);
          if (result.ok) toast.success("Rate deleted");
          else toast.error(result.error);
        })
      }
    >
      <Trash2Icon />
    </Button>
  );
}

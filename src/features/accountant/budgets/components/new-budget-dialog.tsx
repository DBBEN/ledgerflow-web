"use client";

import { useState, useTransition } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { createBudget } from "../actions";
import { fiscalYearLabel } from "../grid";
import type { NewBudgetInput } from "../schemas";

export function NewBudgetDialog({ orgSlug, fiscalYears }: { orgSlug: string; fiscalYears: string[] }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<NewBudgetInput>({
    name: `${fiscalYearLabel(fiscalYears[1] ?? fiscalYears[0])} budget`,
    fiscalYearStart: fiscalYears[1] ?? fiscalYears[0],
    startFrom: "last_year",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon />
          New budget
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New budget</DialogTitle>
          <DialogDescription>An amount for each income and expense account, month by month.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              setError(null);
              const result = await createBudget(orgSlug, values);
              if (result && !result.ok) setError(result.error);
            });
          }}
        >
          <FormError message={error} />
          <Field>
            <FieldLabel htmlFor="budget-name">Name</FieldLabel>
            <Input id="budget-name" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="budget-year">Fiscal year</FieldLabel>
            <Select value={values.fiscalYearStart} onValueChange={(fiscalYearStart) => setValues((v) => ({ ...v, fiscalYearStart }))}>
              <SelectTrigger id="budget-year" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {fiscalYears.map((y) => (
                  <SelectItem key={y} value={y}>
                    {fiscalYearLabel(y)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="budget-start">Start from</FieldLabel>
            <Select value={values.startFrom} onValueChange={(startFrom: NewBudgetInput["startFrom"]) => setValues((v) => ({ ...v, startFrom }))}>
              <SelectTrigger id="budget-start" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="last_year">Last fiscal year&apos;s actual figures</SelectItem>
                <SelectItem value="blank">Nothing (enter every amount)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create budget"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

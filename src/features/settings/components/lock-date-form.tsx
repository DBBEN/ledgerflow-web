"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setLockDate } from "../actions";

export function LockDateForm({ orgSlug, lockDate, disabled }: { orgSlug: string; lockDate: string | null; disabled: boolean }) {
  const [value, setValue] = useState(lockDate ?? "");
  const [pending, startTransition] = useTransition();

  const save = (next: string) =>
    startTransition(async () => {
      const result = await setLockDate(orgSlug, { lockDate: next });
      if (result.ok) {
        setValue(next);
        toast.success(next ? `Books locked through ${next}` : "Lock date cleared");
      } else toast.error(result.error);
    });

  return (
    <div className="space-y-4">
      <Field className="max-w-56">
        <FieldLabel htmlFor="lockDate">Lock transactions on or before</FieldLabel>
        <Input id="lockDate" type="date" value={value} disabled={disabled} onChange={(e) => setValue(e.target.value)} />
        <FieldDescription>Nobody can create, edit or void transactions dated on or before this date.</FieldDescription>
      </Field>
      {disabled ? null : (
        <div className="flex gap-2">
          <Button disabled={pending || value === (lockDate ?? "")} onClick={() => save(value)}>
            {pending ? "Saving…" : "Save lock date"}
          </Button>
          {lockDate ? (
            <Button variant="outline" disabled={pending} onClick={() => save("")}>
              Remove lock
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

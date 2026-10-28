"use client";

import { useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { updateSequence } from "../actions";
import { sequenceSchema, type SequenceInput } from "../schemas";

export function SequenceRow({
  orgSlug,
  sequenceId,
  label,
  defaultValues,
  disabled,
}: {
  orgSlug: string;
  sequenceId: string;
  label: string;
  defaultValues: SequenceInput;
  disabled: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const form = useForm<SequenceInput>({ resolver: zodResolver(sequenceSchema), defaultValues });
  const [prefix, padding, nextValue] = useWatch({ control: form.control, name: ["prefix", "padding", "nextValue"] });
  const preview = `${prefix ?? ""}${String(nextValue ?? 1).padStart(Number(padding) || 1, "0")}`;

  const save = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updateSequence(orgSlug, sequenceId, values);
      if (result.ok) {
        toast.success(`${label} numbering saved`);
        form.reset(values);
      } else toast.error(result.error);
    }),
    (errors) => toast.error(Object.values(errors)[0]?.message ?? "Check the values"),
  );

  return (
    <TableRow>
      <TableCell>{label}</TableCell>
      <TableCell>
        <Input aria-label={`${label} prefix`} className="w-28" disabled={disabled} {...form.register("prefix")} />
      </TableCell>
      <TableCell>
        <Input aria-label={`${label} digits`} className="w-20" type="number" min={1} max={12} disabled={disabled} {...form.register("padding")} />
      </TableCell>
      <TableCell>
        <Input aria-label={`${label} next number`} className="w-28" type="number" min={1} disabled={disabled} {...form.register("nextValue")} />
      </TableCell>
      <TableCell className="font-mono text-xs">{preview}</TableCell>
      <TableCell className="text-right">
        {disabled ? null : (
          <Button size="sm" variant="outline" disabled={pending || !form.formState.isDirty} onClick={save}>
            Save
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

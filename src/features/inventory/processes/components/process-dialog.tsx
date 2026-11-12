"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { FormError } from "@/components/shared/form-error";
import { saveProcess, type SavedProcess } from "../actions";
import { EMPTY_PROCESS, type ProcessInput } from "../schemas";
import { ProcessFields } from "./process-fields";

export function ProcessDialog({
  orgSlug,
  processId,
  defaultValues = EMPTY_PROCESS,
  trigger,
  onSaved,
}: {
  orgSlug: string;
  processId?: string;
  defaultValues?: ProcessInput;
  trigger: React.ReactNode;
  onSaved?: (process: SavedProcess) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<ProcessInput>(defaultValues);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setValue(defaultValues);
          setError(null);
          setFieldErrors({});
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{processId ? "Edit process" : "New process"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError message={error} />
          <ProcessFields idPrefix={processId ?? "new-process"} value={value} onChange={(p) => setValue((v) => ({ ...v, ...p }))} errors={fieldErrors} />
          {processId ? (
            <div className="flex items-center gap-2">
              <Checkbox id="process-active" checked={value.isActive} onCheckedChange={(c) => setValue((v) => ({ ...v, isActive: c === true }))} />
              <Label htmlFor="process-active">Active</Label>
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
                const result = await saveProcess(orgSlug, processId ?? null, value);
                if (!result.ok) {
                  setError(result.error);
                  setFieldErrors(Object.fromEntries(Object.entries(result.fieldErrors ?? {}).map(([k, v]) => [k, v[0] ?? ""])));
                  return;
                }
                toast.success(processId ? "Process updated" : "Process added");
                onSaved?.(result.data);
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

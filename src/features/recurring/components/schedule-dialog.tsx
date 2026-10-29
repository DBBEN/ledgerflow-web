"use client";

import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RepeatIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { saveRecurringSchedule } from "../actions";
import { recurringScheduleSchema, type RecurringScheduleInput, type RecurringScheduleValues } from "../schemas";

// Creates a schedule from a document (sourceDocumentId) or edits a schedule's settings.
export function ScheduleDialog({
  orgSlug,
  documentType,
  scheduleId,
  sourceDocumentId,
  defaultValues,
  canPost,
  triggerLabel,
  triggerVariant = "outline",
}: {
  orgSlug: string;
  documentType: string;
  scheduleId?: string;
  sourceDocumentId?: string;
  defaultValues: RecurringScheduleInput;
  canPost: boolean;
  triggerLabel: string;
  triggerVariant?: "outline" | "default" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<RecurringScheduleInput, unknown, RecurringScheduleValues>({
    resolver: zodResolver(recurringScheduleSchema),
    defaultValues,
  });
  const { errors } = form.formState;
  const [ends, autoPost] = useWatch({ control: form.control, name: ["ends", "autoPost"] });
  const noun = documentType === "invoice" ? "invoice" : documentType === "bill" ? "bill" : "expense";

  const submit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const result = await saveRecurringSchedule(orgSlug, scheduleId ?? null, sourceDocumentId ?? null, values);
      if (result && !result.ok) {
        setError(result.error);
        return;
      }
      toast.success(scheduleId ? "Schedule saved" : "Schedule created");
      setOpen(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant}>
          <RepeatIcon />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{scheduleId ? "Edit schedule" : `Repeat this ${noun}`}</DialogTitle>
          <DialogDescription>
            {scheduleId
              ? "Changes apply to the documents still to come."
              : `A new ${noun} like this one is created on each date, with tax worked out on that date.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate className="space-y-4">
          <FormError message={error} />
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.name} className="sm:col-span-2">
              <FieldLabel htmlFor="schedule-name">Name</FieldLabel>
              <Input id="schedule-name" {...form.register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.intervalCount}>
              <FieldLabel htmlFor="schedule-interval">Repeat every</FieldLabel>
              <div className="flex gap-2">
                <Input id="schedule-interval" className="w-20 text-right tabular-nums" inputMode="numeric" {...form.register("intervalCount")} />
                <Controller
                  control={form.control}
                  name="frequency"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="flex-1" aria-label="Frequency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="weekly">week(s)</SelectItem>
                        <SelectItem value="monthly">month(s)</SelectItem>
                        <SelectItem value="yearly">year(s)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <FieldError errors={[errors.intervalCount]} />
            </Field>
            <Field data-invalid={!!errors.startDate}>
              <FieldLabel htmlFor="schedule-start">First date</FieldLabel>
              <Input id="schedule-start" type="date" {...form.register("startDate")} />
              <FieldError errors={[errors.startDate]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="schedule-ends">Ends</FieldLabel>
              <Controller
                control={form.control}
                name="ends"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="schedule-ends" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">Never</SelectItem>
                      <SelectItem value="on_date">On a date</SelectItem>
                      <SelectItem value="after">After a number of times</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            {ends === "on_date" ? (
              <Field data-invalid={!!errors.endDate}>
                <FieldLabel htmlFor="schedule-end">End date</FieldLabel>
                <Input id="schedule-end" type="date" {...form.register("endDate")} />
                <FieldError errors={[errors.endDate]} />
              </Field>
            ) : ends === "after" ? (
              <Field data-invalid={!!errors.maxOccurrences}>
                <FieldLabel htmlFor="schedule-count">Times</FieldLabel>
                <Input id="schedule-count" className="text-right tabular-nums" inputMode="numeric" {...form.register("maxOccurrences")} />
                <FieldError errors={[errors.maxOccurrences]} />
              </Field>
            ) : null}
          </FieldGroup>
          {canPost ? (
            <div className="space-y-2">
              <Controller
                control={form.control}
                name="autoPost"
                render={({ field }) => (
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(v) => {
                        field.onChange(v === true);
                        if (v !== true) form.setValue("autoSend", false);
                      }}
                    />
                    Post each {noun} automatically
                  </label>
                )}
              />
              {documentType === "invoice" ? (
                <Controller
                  control={form.control}
                  name="autoSend"
                  render={({ field }) => (
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={field.value} disabled={!autoPost} onCheckedChange={(v) => field.onChange(v === true)} />
                      Email it to the customer with the PDF attached
                    </label>
                  )}
                />
              ) : null}
              <FieldDescription>
                {autoPost ? "" : `Otherwise each ${noun} is saved as a draft for you to review and post. `}
                Documents are created as you, with your permissions.
              </FieldDescription>
            </div>
          ) : (
            <FieldDescription>Each {noun} is saved as a draft for someone who can post to review.</FieldDescription>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : scheduleId ? "Save schedule" : "Create schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

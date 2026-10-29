"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { saveReminderSettings } from "./actions";
import { REMINDER_DAY_OPTIONS, reminderDayLabel, type ReminderSettings } from "./schemas";

export function ReminderSettingsForm({ orgSlug, initial, canManage }: { orgSlug: string; initial: ReminderSettings; canManage: boolean }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [days, setDays] = useState<number[]>(initial.days);
  const [pending, startTransition] = useTransition();
  const toggle = (day: number, on: boolean) => setDays((d) => (on ? [...d, day] : d.filter((x) => x !== day)));

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveReminderSettings(orgSlug, { enabled, days });
          if (result.ok) toast.success("Reminder settings saved");
          else toast.error(result.error);
        });
      }}
    >
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={enabled} disabled={!canManage} onCheckedChange={(v) => setEnabled(v === true)} />
        Email customers about unpaid invoices
      </label>
      <fieldset className="space-y-2" disabled={!canManage || !enabled}>
        <legend className="mb-2 text-sm text-muted-foreground">Send a reminder (up to 6):</legend>
        {REMINDER_DAY_OPTIONS.map((day) => (
          <label key={day} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={days.includes(day)}
              disabled={!canManage || !enabled || (!days.includes(day) && days.length >= 6)}
              onCheckedChange={(v) => toggle(day, v === true)}
            />
            {reminderDayLabel(day)}
          </label>
        ))}
      </fieldset>
      {canManage ? (
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      ) : null}
    </form>
  );
}

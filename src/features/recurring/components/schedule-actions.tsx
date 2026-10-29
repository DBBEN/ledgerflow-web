"use client";

import { useTransition } from "react";
import { PlayIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/shared/confirm-button";
import type { ActionResult } from "@/lib/errors";
import { deleteRecurringSchedule, runRecurringSchedulesNow, setRecurringScheduleStatus, setScheduleTemplate } from "../actions";

export function ScheduleStatusActions({
  orgSlug,
  scheduleId,
  status,
  hasDocuments,
  listHref,
}: {
  orgSlug: string;
  scheduleId: string;
  status: string;
  hasDocuments: boolean;
  listHref: string;
}) {
  const [pending, startTransition] = useTransition();
  const run = (label: string, action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(label);
      else toast.error(result.error);
    });

  return (
    <>
      {status === "active" ? (
        <Button variant="outline" disabled={pending} onClick={() => run("Schedule paused", () => setRecurringScheduleStatus(orgSlug, scheduleId, "paused"))}>
          Pause
        </Button>
      ) : null}
      {status === "paused" ? (
        <Button disabled={pending} onClick={() => run("Schedule resumed", () => setRecurringScheduleStatus(orgSlug, scheduleId, "active"))}>
          Resume
        </Button>
      ) : null}
      {status !== "ended" && hasDocuments ? (
        <ConfirmButton
          label="End"
          variant="ghost"
          title="End this schedule?"
          description="No more documents will be created. The ones already created stay as they are. Editing the schedule starts it again."
          confirmLabel="End schedule"
          successMessage="Schedule ended"
          onConfirm={() => setRecurringScheduleStatus(orgSlug, scheduleId, "ended")}
        />
      ) : null}
      {!hasDocuments ? (
        <ConfirmButton
          label="Delete"
          variant="ghost"
          title="Delete this schedule?"
          description="It hasn't created any documents yet. This can't be undone."
          confirmLabel="Delete schedule"
          destructive
          onConfirm={() => deleteRecurringSchedule(orgSlug, scheduleId, listHref)}
        />
      ) : null}
    </>
  );
}

export function RunSchedulesButton({ orgSlug }: { orgSlug: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await runRecurringSchedulesNow(orgSlug);
          if (!result.ok) toast.error(result.error);
          else toast.success(result.data.created === 0 ? "Nothing is due today" : `${result.data.created} document(s) created`);
        })
      }
    >
      <PlayIcon />
      Run what&apos;s due
    </Button>
  );
}

// On a document a schedule created: future documents copy this one.
export function UseAsTemplateButton({ orgSlug, scheduleId, documentId }: { orgSlug: string; scheduleId: string; documentId: string }) {
  return (
    <ConfirmButton
      label="Use for future ones"
      variant="ghost"
      title="Use this document for future ones?"
      description="The schedule copies this document's customer or vendor, lines, terms and notes from now on. Documents already created don't change."
      confirmLabel="Update schedule"
      successMessage="Schedule updated"
      onConfirm={() => setScheduleTemplate(orgSlug, scheduleId, documentId)}
    />
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { documentHref } from "@/features/documents/paths";
import { getRecurringSchedule, listRecurringSchedules } from "../queries";
import { recurringHref, RECURRING_TYPE_LABELS } from "../paths";
import { describeFrequency, toFormValues } from "../schemas";
import { RunSchedulesButton, ScheduleStatusActions } from "./schedule-actions";
import { ScheduleDialog } from "./schedule-dialog";

const AREAS = {
  sales: { types: ["invoice"] as const, title: "Recurring invoices", noun: "invoice", from: "invoices", permission: "sales.documents.create" as const },
  purchases: { types: ["bill", "expense"] as const, title: "Recurring bills and expenses", noun: "bill or expense", from: "bills or expenses", permission: "purchases.documents.create" as const },
};

export function ScheduleStatus({ status, lastError }: { status: string; lastError?: string | null }) {
  if (status === "paused" && lastError) return <Badge variant="destructive">Paused: error</Badge>;
  return <Badge variant={status === "active" ? "secondary" : "outline"}>{status === "active" ? "Active" : status === "paused" ? "Paused" : "Ended"}</Badge>;
}

export async function RecurringListPage({ orgSlug, area }: { orgSlug: string; area: keyof typeof AREAS }) {
  const config = AREAS[area];
  const context = await getOrgContext(orgSlug);
  const schedules = await listRecurringSchedules(context.organization.id, [...config.types]);
  const canRun = can(context, config.permission);

  return (
    <>
      <PageHeader
        title={config.title}
        description={`To repeat a ${config.noun}, open it and choose Make recurring.`}
        actions={canRun && schedules.some((s) => s.status === "active") ? <RunSchedulesButton orgSlug={orgSlug} /> : null}
      />
      {schedules.length === 0 ? (
        <EmptyState title="No schedules yet" description={`Open one of your ${config.from} and choose Make recurring.`} />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                {area === "purchases" ? <TableHead className="w-24">Type</TableHead> : null}
                <TableHead>{area === "sales" ? "Customer" : "Vendor"}</TableHead>
                <TableHead className="hidden md:table-cell">Repeats</TableHead>
                <TableHead className="w-28">Next</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="hidden w-24 text-right sm:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {schedules.map((s) => (
                <TableRow key={s.id} className="relative">
                  <TableCell>
                    <Link href={recurringHref(orgSlug, s.document_type, s.id)} className="font-medium after:absolute after:inset-0 hover:underline">
                      {s.name}
                    </Link>
                  </TableCell>
                  {area === "purchases" ? <TableCell>{RECURRING_TYPE_LABELS[s.document_type]}</TableCell> : null}
                  <TableCell>{s.contacts?.display_name ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="hidden md:table-cell">{describeFrequency(s.frequency, s.interval_count)}</TableCell>
                  <TableCell>{s.next_run_date ?? "—"}</TableCell>
                  <TableCell>
                    <ScheduleStatus status={s.status} lastError={s.last_error} />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{s.occurrences}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

type TemplateLine = { description?: string | null; quantity?: string | number; unit_price?: string | number };

export async function RecurringDetailPage({ orgSlug, area, scheduleId }: { orgSlug: string; area: keyof typeof AREAS; scheduleId: string }) {
  const config = AREAS[area];
  const context = await getOrgContext(orgSlug);
  const detail = await getRecurringSchedule(context.organization.id, scheduleId);
  if (!detail || !(config.types as readonly string[]).includes(detail.schedule.document_type)) notFound();
  const { schedule: s, documents, runAs } = detail;
  const canEdit = can(context, config.permission);
  const canPost = can(context, area === "sales" ? "sales.documents.post" : "purchases.documents.post");
  const currency = context.organization.base_currency;
  const listHref = recurringHref(orgSlug, s.document_type);
  const lines = ((s.template as { lines?: TemplateLine[] })?.lines ?? []) as TemplateLine[];
  const until = s.end_date ? `until ${s.end_date}` : s.max_occurrences ? `${s.max_occurrences} times` : "with no end date";

  return (
    <>
      <Link href={listHref} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        {config.title}
      </Link>
      <PageHeader
        title={s.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ScheduleStatus status={s.status} lastError={s.last_error} />
            <span>{RECURRING_TYPE_LABELS[s.document_type]}</span>
            {s.contacts ? <span className="font-medium text-foreground">{s.contacts.display_name}</span> : null}
            <span>
              · {describeFrequency(s.frequency, s.interval_count)} from {s.start_date}, {until}
            </span>
          </span>
        }
        actions={
          canEdit ? (
            <>
              <ScheduleDialog
                orgSlug={orgSlug}
                documentType={s.document_type}
                scheduleId={s.id}
                defaultValues={toFormValues(s)}
                canPost={canPost}
                triggerLabel="Edit schedule"
              />
              <ScheduleStatusActions orgSlug={orgSlug} scheduleId={s.id} status={s.status} hasDocuments={documents.length > 0} listHref={listHref} />
            </>
          ) : null
        }
      />
      {s.last_error ? (
        <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
          Paused because the last run failed: {s.last_error}. Fix the cause (or edit the schedule), then resume it.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Created so far</CardTitle>
            </CardHeader>
            <CardContent>
              {documents.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing yet. The first one is created on {s.next_run_date ?? s.start_date}.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {documents.map((d) => (
                      <TableRow key={d.id} className="relative">
                        <TableCell>{d.document_date}</TableCell>
                        <TableCell className="font-mono text-xs">
                          <Link href={documentHref(orgSlug, d.document_type, d.id)} className="after:absolute after:inset-0 hover:underline">
                            {d.number ?? "Draft"}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={d.status} documentType={d.document_type} />
                          {d.sent_at ? <span className="ml-2 text-xs text-muted-foreground">sent</span> : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={d.total} currency={currency} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">How it runs</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                <Item label="Next date" value={s.next_run_date ?? "—"} />
                <Item label="Each one is" value={s.auto_post ? (s.auto_send ? "posted and emailed to the customer" : "posted") : "saved as a draft"} />
                <Item label="Created as" value={runAs?.full_name ?? runAs?.email ?? "—"} />
                <Item label="Last run" value={s.last_run_at ? new Date(s.last_run_at).toLocaleString("en-PH") : "—"} />
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Template</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <ul className="space-y-1">
                {lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="truncate">{l.description ?? "Item"}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {String(l.quantity ?? "")} × <Money value={String(l.unit_price ?? "0")} currency={currency} />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                To change the lines, edit the latest document and choose Use for future ones on it.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

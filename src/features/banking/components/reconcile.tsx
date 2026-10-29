"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CheckCircle2Icon, LandmarkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, sum, toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";
import { completeReconciliation, setReconciliationLines, startReconciliation, undoReconciliation } from "../actions";
import { reconciliationStartSchema, toStatementBalance, type ReconciliationStartInput } from "../schemas";

export function StartReconciliation({
  orgSlug,
  accountId,
  subtype,
  defaultEndDate,
}: {
  orgSlug: string;
  accountId: string;
  subtype: string;
  defaultEndDate: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const form = useForm<ReconciliationStartInput>({
    resolver: zodResolver(reconciliationStartSchema),
    defaultValues: { statementEndDate: defaultEndDate, statementEndingBalance: "" },
  });
  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setError(null);
      const r = await startReconciliation(orgSlug, accountId, subtype, values);
      if (!r.ok) return setError(r.error);
      router.refresh();
    }),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl rounded-lg border p-4">
      <FieldGroup>
        <FormError message={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.statementEndDate}>
            <FieldLabel htmlFor="rec-end">Statement end date</FieldLabel>
            <Input id="rec-end" type="date" {...form.register("statementEndDate")} />
            <FieldError errors={[errors.statementEndDate]} />
          </Field>
          <Field data-invalid={!!errors.statementEndingBalance}>
            <FieldLabel htmlFor="rec-balance">{subtype === "credit_card" ? "Statement balance owed" : "Statement ending balance"}</FieldLabel>
            <Input id="rec-balance" inputMode="decimal" className="text-right tabular-nums" {...form.register("statementEndingBalance")} />
            <FieldError errors={[errors.statementEndingBalance]} />
          </Field>
        </div>
        <FieldDescription>Copy both from the bank statement. Then tick what appears on it.</FieldDescription>
      </FieldGroup>
      <Button type="submit" className="mt-4" disabled={pending}>
        <LandmarkIcon />
        {pending ? "Starting…" : "Start reconciling"}
      </Button>
    </form>
  );
}

type Line = {
  journal_line_id: string;
  entry_date: string;
  document_id: string;
  document_type: Parameters<typeof documentHref>[1];
  number: string | null;
  contact_name: string | null;
  description: string | null;
  amount: string;
  cleared: boolean;
  statement_matched: boolean;
};

// Tick the book lines that appear on the statement until the difference is zero. Every tick is
// saved as it happens, so the work survives a reload.
export function ReconcileLines({
  orgSlug,
  reconciliation,
  lines,
  subtype,
  currency,
}: {
  orgSlug: string;
  reconciliation: { id: string; statement_end_date: string; opening_balance: string; statement_ending_balance: string };
  lines: Line[];
  subtype: string;
  currency: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cleared, setCleared] = useOptimistic(
    new Set(lines.filter((l) => l.cleared).map((l) => l.journal_line_id)),
    (state, change: { ids: string[]; on: boolean }) => {
      const next = new Set(state);
      for (const id of change.ids) {
        if (change.on) next.add(id);
        else next.delete(id);
      }
      return next;
    },
  );

  const toggle = (ids: string[], on: boolean) =>
    startTransition(async () => {
      setCleared({ ids, on });
      const r = await setReconciliationLines(orgSlug, reconciliation.id, ids, on);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });

  // Shown the way the statement shows them (a credit card's balance owed as positive).
  const show = (ledger: string) => toStatementBalance(ledger, subtype);
  const ticked = lines.filter((l) => cleared.has(l.journal_line_id));
  const opening = toDecimal(reconciliation.opening_balance);
  const clearedBalance = opening.plus(sum(ticked.map((l) => l.amount)));
  const target = toDecimal(reconciliation.statement_ending_balance);
  const difference = target.minus(clearedBalance);
  const deposits = sum(ticked.filter((l) => toDecimal(l.amount).isPositive()).map((l) => l.amount));
  const withdrawals = sum(ticked.filter((l) => toDecimal(l.amount).isNegative()).map((l) => l.amount)).abs();
  const allIds = lines.map((l) => l.journal_line_id);
  const allTicked = lines.length > 0 && ticked.length === lines.length;

  return (
    <div className="space-y-4">
      <dl className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
        <Summary label="Opening balance" value={formatMoney(show(opening.toFixed(2)), currency)} />
        <Summary label="Money in ticked" value={formatMoney(deposits, currency)} />
        <Summary label="Money out ticked" value={formatMoney(withdrawals, currency)} />
        <Summary label="Cleared balance" value={formatMoney(show(clearedBalance.toFixed(2)), currency)} />
        <Summary label="Statement balance" value={formatMoney(show(target.toFixed(2)), currency)} />
        <Summary
          label="Difference"
          value={formatMoney(show(difference.toFixed(2)), currency)}
          className={difference.isZero() ? "text-primary" : "text-destructive"}
        />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Statement ending {reconciliation.statement_end_date}. Lines matched to the imported statement start ticked.
        </p>
        <div className="flex gap-2">
          <ConfirmButton
            label="Cancel"
            title="Cancel this reconciliation?"
            description="The ticks are cleared. Nothing in the books changes."
            confirmLabel="Cancel reconciliation"
            variant="ghost"
            successMessage="Reconciliation cancelled"
            onConfirm={async () => {
              const r = await undoReconciliation(orgSlug, reconciliation.id);
              router.refresh();
              return r;
            }}
          />
          <Button
            disabled={pending || !difference.isZero()}
            onClick={() =>
              startTransition(async () => {
                const r = await completeReconciliation(orgSlug, reconciliation.id);
                if (!r.ok) return void toast.error(r.error);
                toast.success("Reconciled");
                router.refresh();
              })
            }
          >
            <CheckCircle2Icon />
            Finish
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox checked={allTicked} aria-label="Tick all" onCheckedChange={(v) => toggle(allIds, v === true)} />
              </TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Document</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Money out</TableHead>
              <TableHead className="text-right">Money in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => {
              const amount = toDecimal(l.amount);
              const on = cleared.has(l.journal_line_id);
              return (
                <TableRow key={l.journal_line_id} className={cn(on && "bg-primary/5")}>
                  <TableCell>
                    <Checkbox
                      checked={on}
                      aria-label={`Tick ${l.number ?? l.entry_date} ${formatMoney(amount, currency)}`}
                      onCheckedChange={(v) => toggle([l.journal_line_id], v === true)}
                    />
                  </TableCell>
                  <TableCell className="tabular-nums">{l.entry_date}</TableCell>
                  <TableCell>
                    <Link className="hover:underline" href={documentHref(orgSlug, l.document_type, l.document_id)}>
                      {l.number ?? DOCUMENT_TYPE_LABELS[l.document_type]}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-72 truncate text-muted-foreground">{[l.contact_name, l.description].filter(Boolean).join(" · ")}</TableCell>
                  <TableCell className="text-right tabular-nums">{amount.isNegative() ? formatMoney(amount.abs(), currency) : ""}</TableCell>
                  <TableCell className="text-right tabular-nums">{amount.isPositive() ? formatMoney(amount, currency) : ""}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Summary({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("font-medium tabular-nums", className)}>{value}</dd>
    </div>
  );
}

export function UndoReconciliationButton({ orgSlug, reconciliationId }: { orgSlug: string; reconciliationId: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label="Undo"
      title="Undo this reconciliation?"
      description="Its transactions become unticked so they can be changed or reconciled again."
      confirmLabel="Undo reconciliation"
      variant="ghost"
      successMessage="Reconciliation undone"
      onConfirm={async () => {
        const r = await undoReconciliation(orgSlug, reconciliationId);
        router.refresh();
        return r;
      }}
    />
  );
}

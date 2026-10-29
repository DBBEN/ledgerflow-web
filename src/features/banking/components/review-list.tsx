"use client";

import { Fragment, useState, useTransition } from "react";
import Link from "next/link";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDownIcon, ChevronRightIcon, SparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Combobox } from "@/components/shared/combobox";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { FormError } from "@/components/shared/form-error";
import { Money } from "@/components/shared/money";
import { formatMoney, sum, toDecimal } from "@/lib/money";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";
import {
  categorizeBankTransaction,
  excludeBankTransaction,
  getMatchCandidates,
  matchBankTransaction,
  undoBankTransaction,
} from "../actions";
import type { BankingLookups, BankTransactionRow, ReviewStatus } from "../queries";
import { CATEGORIZE_KINDS, categorizeSchema, type CategorizeInput } from "../schemas";

type Props = {
  orgSlug: string;
  accountId: string;
  view: ReviewStatus;
  rows: BankTransactionRow[];
  lookups: BankingLookups;
  currency: string;
  canManage: boolean;
};

export function ReviewList({ orgSlug, accountId, view, rows, lookups, currency, canManage }: Props) {
  const [open, setOpen] = useState<string | null>(view === "unreviewed" ? (rows[0]?.id ?? null) : null);
  const columns = view === "unreviewed" ? 5 : 6;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-28">Date</TableHead>
            <TableHead>Description</TableHead>
            <TableHead className="text-right">Money out</TableHead>
            <TableHead className="text-right">Money in</TableHead>
            {view === "reviewed" ? <TableHead>In the books as</TableHead> : null}
            <TableHead className="w-32 text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const amount = toDecimal(r.amount);
            const expanded = open === r.id;
            return (
              <Fragment key={r.id}>
                <TableRow className={expanded ? "bg-muted/40 hover:bg-muted/40" : undefined}>
                  <TableCell className="tabular-nums">{r.txnDate}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="font-medium">{r.description}</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {r.reference ? <span>Ref. {r.reference}</span> : null}
                      {view === "unreviewed" && r.rule ? (
                        <Badge variant="secondary" className="gap-1">
                          <SparklesIcon className="size-3" />
                          Rule: {r.rule.name}
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{amount.isNegative() ? <Money value={amount.abs()} currency={currency} /> : null}</TableCell>
                  <TableCell className="text-right">{amount.isPositive() ? <Money value={amount} currency={currency} /> : null}</TableCell>
                  {view === "reviewed" ? (
                    <TableCell className="whitespace-normal text-sm">
                      <span className="text-muted-foreground">{r.status === "matched" ? "Matched to " : "Recorded as "}</span>
                      {r.documents.map((d, i) => (
                        <Fragment key={d.id}>
                          {i ? ", " : null}
                          <Link className="text-primary hover:underline" href={documentHref(orgSlug, d.document_type, d.id)}>
                            {d.number ?? DOCUMENT_TYPE_LABELS[d.document_type]}
                          </Link>
                        </Fragment>
                      ))}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right">
                    {!canManage ? null : view === "unreviewed" ? (
                      <Button size="sm" variant={expanded ? "secondary" : "outline"} onClick={() => setOpen(expanded ? null : r.id)} aria-expanded={expanded}>
                        {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
                        Review
                      </Button>
                    ) : view === "reviewed" ? (
                      <ConfirmButton
                        label="Undo"
                        title="Undo this line?"
                        description={
                          r.status === "categorized"
                            ? "The document recorded from this line is voided and the line goes back to review."
                            : "The match is removed; the books don't change. The line goes back to review."
                        }
                        confirmLabel="Undo"
                        variant="ghost"
                        successMessage="Back in review"
                        onConfirm={() => undoBankTransaction(orgSlug, r.id)}
                      />
                    ) : (
                      <RestoreButton orgSlug={orgSlug} id={r.id} />
                    )}
                  </TableCell>
                </TableRow>
                {expanded ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={columns + 1} className="bg-muted/20 p-4 whitespace-normal">
                      <ReviewPanel orgSlug={orgSlug} accountId={accountId} row={r} lookups={lookups} currency={currency} onDone={() => setOpen(null)} />
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function RestoreButton({ orgSlug, id }: { orgSlug: string; id: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await excludeBankTransaction(orgSlug, id, false);
          if (r.ok) toast.success("Back in review");
          else toast.error(r.error);
        })
      }
    >
      Restore
    </Button>
  );
}

function ReviewPanel({
  orgSlug,
  accountId,
  row,
  lookups,
  currency,
  onDone,
}: {
  orgSlug: string;
  accountId: string;
  row: BankTransactionRow;
  lookups: BankingLookups;
  currency: string;
  onDone: () => void;
}) {
  const candidates = useQuery({ queryKey: ["bank-candidates", row.id], queryFn: () => getMatchCandidates(orgSlug, row.id) });
  const hasExact = (candidates.data ?? []).some((c) => c.exact);
  // Until the user picks a tab: a rule's suggestion first, else Match when a same-amount
  // transaction exists, else Record new.
  const [chosen, setTab] = useState<string | null>(null);
  const tab = chosen ?? (row.rule ? "record" : !candidates.data || hasExact ? "match" : "record");
  const [pending, startTransition] = useTransition();

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="match">{hasExact ? "Match · suggested" : "Match"}</TabsTrigger>
          <TabsTrigger value="record">Record new</TabsTrigger>
        </TabsList>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await excludeBankTransaction(orgSlug, row.id, true);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Excluded");
              onDone();
            })
          }
        >
          Exclude
        </Button>
      </div>
      <TabsContent value="match" className="mt-3">
        <MatchPanel orgSlug={orgSlug} row={row} candidates={candidates} currency={currency} onDone={onDone} />
      </TabsContent>
      <TabsContent value="record" className="mt-3">
        <CategorizePanel orgSlug={orgSlug} accountId={accountId} row={row} lookups={lookups} onDone={onDone} />
      </TabsContent>
    </Tabs>
  );
}

function MatchPanel({
  orgSlug,
  row,
  candidates,
  currency,
  onDone,
}: {
  orgSlug: string;
  row: BankTransactionRow;
  candidates: ReturnType<typeof useQuery<Awaited<ReturnType<typeof getMatchCandidates>>>>;
  currency: string;
  onDone: () => void;
}) {
  const [selected, setSelected] = useState<string[] | null>(null);
  const [pending, startTransition] = useTransition();
  const list = candidates.data ?? [];
  const chosen = selected ?? (list.find((c) => c.exact) ? [list.find((c) => c.exact)!.journal_line_id] : []);
  const total = sum(list.filter((c) => chosen.includes(c.journal_line_id)).map((c) => c.amount));
  const difference = toDecimal(row.amount).minus(total);

  if (candidates.isLoading) return <p className="text-sm text-muted-foreground">Looking for transactions in the books…</p>;
  if (!list.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing in the books within 45 days fits this line. Record it as new, or record the payment or bill first and come back.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Tick the transactions in the books that make up this line. Several can add up to one deposit.</p>
      <ul className="divide-y rounded-md border bg-background">
        {list.map((c) => (
          <li key={c.journal_line_id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
              <Checkbox
                checked={chosen.includes(c.journal_line_id)}
                onCheckedChange={(v) =>
                  setSelected(v === true ? [...chosen, c.journal_line_id] : chosen.filter((x) => x !== c.journal_line_id))
                }
              />
              <span className="w-24 tabular-nums">{c.entry_date}</span>
              <span className="font-medium">{c.number ?? DOCUMENT_TYPE_LABELS[c.document_type as keyof typeof DOCUMENT_TYPE_LABELS]}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{[c.contact_name, c.description].filter(Boolean).join(" · ")}</span>
              {c.exact ? <Badge variant="secondary">Same amount</Badge> : null}
              <Money value={c.amount} currency={currency} className="w-28 text-right" />
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={difference.isZero() ? "text-muted-foreground" : "text-destructive"}>
          Selected {formatMoney(total, currency)} of {formatMoney(row.amount, currency)}
          {difference.isZero() ? "" : ` · difference ${formatMoney(difference, currency)}`}
        </span>
        <Button
          disabled={pending || !chosen.length || !difference.isZero()}
          onClick={() =>
            startTransition(async () => {
              const r = await matchBankTransaction(orgSlug, row.id, chosen);
              if (!r.ok) return void toast.error(r.error);
              toast.success("Matched");
              onDone();
            })
          }
        >
          Match
        </Button>
      </div>
    </div>
  );
}

function CategorizePanel({
  orgSlug,
  accountId,
  row,
  lookups,
  onDone,
}: {
  orgSlug: string;
  accountId: string;
  row: BankTransactionRow;
  lookups: BankingLookups;
  onDone: () => void;
}) {
  const out = toDecimal(row.amount).isNegative();
  const ruleAccount = row.rule?.category_account_id ?? "";
  const ruleIsExpense = lookups.expenseAccounts.some((a) => a.value === ruleAccount);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<CategorizeInput>({
    resolver: zodResolver(categorizeSchema),
    defaultValues: {
      kind: out && (ruleIsExpense || !ruleAccount) ? "expense" : "journal",
      accountId: ruleAccount,
      contactId: row.rule?.contact_id ?? "",
      taxCodeId: row.rule?.tax_code_id ?? "",
      description: row.description,
    },
  });
  const { errors } = form.formState;
  const kind = useWatch({ control: form.control, name: "kind" });
  const options =
    kind === "expense"
      ? lookups.expenseAccounts
      : kind === "transfer"
        ? lookups.moneyAccounts.filter((a) => a.value !== accountId)
        : lookups.journalAccounts;

  const onSubmit = form.handleSubmit((values) => {
    if (values.kind === "expense" && lookups.vatRequired && !values.taxCodeId) {
      form.setError("taxCodeId", { message: "Choose the VAT treatment (VAT-exempt if the receipt shows no VAT)" });
      return;
    }
    startTransition(async () => {
      setError(null);
      const r = await categorizeBankTransaction(orgSlug, row.id, values);
      if (!r.ok) return setError(r.error);
      toast.success("Recorded");
      onDone();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={error} />
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Record as">
          {CATEGORIZE_KINDS.filter((k) => out || k.value !== "expense").map((k) => (
            <Button
              key={k.value}
              type="button"
              size="sm"
              role="radio"
              aria-checked={kind === k.value}
              variant={kind === k.value ? "default" : "outline"}
              onClick={() => {
                form.setValue("kind", k.value);
                form.setValue("accountId", k.value === "expense" && ruleIsExpense ? ruleAccount : "");
              }}
            >
              {k.label}
            </Button>
          ))}
        </div>
        <FieldDescription>{CATEGORIZE_KINDS.find((k) => k.value === kind)?.hint}</FieldDescription>
        <div className="grid gap-4 md:grid-cols-2">
          <Field data-invalid={!!errors.accountId}>
            <FieldLabel>{kind === "transfer" ? (out ? "Transferred to" : "Transferred from") : "Account"}</FieldLabel>
            <Controller
              control={form.control}
              name="accountId"
              render={({ field }) => (
                <Combobox value={field.value} onChange={field.onChange} options={options} ariaLabel="Account" placeholder="Choose an account…" invalid={!!errors.accountId} />
              )}
            />
            <FieldError errors={[errors.accountId]} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`desc-${row.id}`}>Description</FieldLabel>
            <Input id={`desc-${row.id}`} {...form.register("description")} />
          </Field>
          {kind === "expense" ? (
            <>
              <Field>
                <FieldLabel>Vendor (optional)</FieldLabel>
                <Controller
                  control={form.control}
                  name="contactId"
                  render={({ field }) => (
                    <Combobox value={field.value} onChange={field.onChange} options={lookups.contacts} ariaLabel="Vendor" placeholder="No vendor" />
                  )}
                />
              </Field>
              <Field data-invalid={!!errors.taxCodeId}>
                <FieldLabel>{lookups.vatRequired ? "VAT" : "VAT (optional)"}</FieldLabel>
                <Controller
                  control={form.control}
                  name="taxCodeId"
                  render={({ field }) => (
                    <Combobox
                      value={field.value}
                      onChange={field.onChange}
                      options={lookups.vatCodes}
                      ariaLabel="VAT code"
                      placeholder={lookups.vatRequired ? "Choose…" : "No VAT"}
                      invalid={!!errors.taxCodeId}
                    />
                  )}
                />
                <FieldError errors={[errors.taxCodeId]} />
                <FieldDescription>The bank amount includes the VAT.</FieldDescription>
              </Field>
            </>
          ) : null}
        </div>
      </FieldGroup>
      <div className="mt-4 flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Recording…" : "Record"}
        </Button>
      </div>
    </form>
  );
}

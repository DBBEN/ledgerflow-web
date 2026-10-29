import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, LandmarkIcon, PencilIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DOCUMENT_TYPE_LABELS, documentHref } from "@/features/documents/paths";
import { BankAccountDialog } from "@/features/banking/components/bank-account-dialog";
import { ReviewList } from "@/features/banking/components/review-list";
import { getBankAccount, getBankingLookups, listBankTransactions, type ReviewStatus } from "@/features/banking/queries";
import { toStatementBalance } from "@/features/banking/schemas";
import { orgToday } from "@/features/reports/params";
import { addDays, formatDate, isIsoDate } from "@/features/reports/periods";

export const metadata: Metadata = { title: "Bank account" };

const TABS = [
  { key: "unreviewed", label: "To review" },
  { key: "reviewed", label: "Reviewed" },
  { key: "excluded", label: "Excluded" },
  { key: "register", label: "Account register" },
] as const;

const KINDS = ["bank", "e_wallet", "credit_card", "cash"] as const;

export default async function BankAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; accountId: string }>;
  searchParams: Promise<{ tab?: string; from?: string; to?: string }>;
}) {
  const [{ orgSlug, accountId }, sp] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.banking);
  const organizationId = context.organization.id;
  const account = await getBankAccount(organizationId, accountId);
  if (!account) notFound();
  const currency = context.organization.base_currency;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "unreviewed";
  const base = `/o/${orgSlug}/banking/${accountId}`;
  const canManage = can(context, "banking.transactions.manage");
  const supabase = await createClient();
  const { data: ledger } = await supabase.from("accounts").select("description").eq("id", accountId).single();
  const kind = KINDS.find((k) => k === account.account_subtype) ?? "bank";

  return (
    <>
      <Link href={`/o/${orgSlug}/banking`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" />
        Banking
      </Link>
      <PageHeader
        title={account.name}
        description={
          <>
            {[account.institution, account.account_number_last4 ? `···· ${account.account_number_last4}` : null, account.code].filter(Boolean).join(" · ")}
            {" · "}
            {account.account_subtype === "credit_card" ? "Owed per the books " : "Balance per the books "}
            <Money value={toStatementBalance(account.book_balance, account.account_subtype)} currency={currency} className="font-medium text-foreground" />
            {account.last_reconciled_date ? ` · reconciled to ${formatDate(account.last_reconciled_date)}` : ""}
          </>
        }
        actions={
          <>
            {can(context, "banking.accounts.manage") ? (
              <BankAccountDialog
                orgSlug={orgSlug}
                accountId={accountId}
                defaultValues={{
                  kind,
                  code: account.code,
                  name: account.name,
                  institution: account.institution ?? "",
                  accountNumberLast4: account.account_number_last4 ?? "",
                  description: ledger?.description ?? "",
                }}
                trigger={
                  <Button variant="outline">
                    <PencilIcon />
                    Details
                  </Button>
                }
              />
            ) : null}
            {can(context, "banking.reconciliations.manage") ? (
              <Button variant="outline" asChild>
                <Link href={`${base}/reconcile`}>
                  <LandmarkIcon />
                  Reconcile
                </Link>
              </Button>
            ) : null}
            {canManage ? (
              <Button asChild>
                <Link href={`${base}/import`}>
                  <UploadIcon />
                  Import statement
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b" aria-label="Account views">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`${base}?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.key === "unreviewed" && account.to_review > 0 ? ` (${account.to_review})` : ""}
          </Link>
        ))}
      </nav>

      {tab === "register" ? (
        <Register
          orgSlug={orgSlug}
          organizationId={organizationId}
          accountId={accountId}
          subtype={account.account_subtype}
          currency={currency}
          today={orgToday(context.organization.timezone)}
          sp={sp}
        />
      ) : (
        <Review orgSlug={orgSlug} accountId={accountId} view={tab} currency={currency} canManage={canManage} organizationId={organizationId} />
      )}
    </>
  );
}

const EMPTY: Record<ReviewStatus, [string, string]> = {
  unreviewed: ["Nothing to review", "Import a statement to match its lines to the books."],
  reviewed: ["Nothing reviewed yet", "Lines you match or record show here."],
  excluded: ["Nothing excluded", "Duplicates and lines you leave out of the books show here."],
};

async function Review({
  orgSlug,
  accountId,
  view,
  currency,
  canManage,
  organizationId,
}: {
  orgSlug: string;
  accountId: string;
  view: ReviewStatus;
  currency: string;
  canManage: boolean;
  organizationId: string;
}) {
  const [rows, lookups] = await Promise.all([listBankTransactions(accountId, view), getBankingLookups(organizationId)]);
  if (rows.length === 0) {
    return (
      <EmptyState
        title={EMPTY[view][0]}
        description={EMPTY[view][1]}
        action={
          view === "unreviewed" && canManage ? (
            <Button asChild>
              <Link href={`/o/${orgSlug}/banking/${accountId}/import`}>Import statement</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }
  return <ReviewList orgSlug={orgSlug} accountId={accountId} view={view} rows={rows} lookups={lookups} currency={currency} canManage={canManage} />;
}

// Every posting to the account with a running balance and its banking state.
async function Register({
  orgSlug,
  organizationId,
  accountId,
  subtype,
  currency,
  today,
  sp,
}: {
  orgSlug: string;
  organizationId: string;
  accountId: string;
  subtype: string;
  currency: string;
  today: string;
  sp: { from?: string; to?: string };
}) {
  const to = isIsoDate(sp.to) ? sp.to : today;
  const from = isIsoDate(sp.from) ? sp.from : addDays(to, -89);
  const supabase = await createClient();
  const [{ data: summary }, { data: lines }] = await Promise.all([
    supabase
      .rpc("account_summary", { p_organization_id: organizationId, p_from: from, p_to: to })
      .select("account_id, opening_balance::text")
      .eq("account_id", accountId)
      .maybeSingle(),
    supabase
      .rpc("bank_register", { p_organization_id: organizationId, p_account_id: accountId, p_from: from, p_to: to })
      .select("journal_line_id, entry_kind, entry_date, document_id, document_type, number, contact_name, description, debit::text, credit::text, is_matched, is_reconciled"),
  ]);
  const opening = toDecimal(summary?.opening_balance ?? "0");
  const shown = (v: typeof opening) => toStatementBalance(v.toFixed(2), subtype);
  const rows = (lines ?? []).reduce<{ line: NonNullable<typeof lines>[number]; balance: typeof opening }[]>(
    (acc, line) => [...acc, { line, balance: (acc.at(-1)?.balance ?? opening).plus(toDecimal(line.debit)).minus(toDecimal(line.credit)) }],
    [],
  );

  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value="register" />
        <label className="grid gap-1 text-xs text-muted-foreground">
          From
          <input type="date" name="from" defaultValue={from} className="h-9 rounded-md border bg-background px-3 text-sm text-foreground" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          To
          <input type="date" name="to" defaultValue={to} className="h-9 rounded-md border bg-background px-3 text-sm text-foreground" />
        </label>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Document</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Money out</TableHead>
              <TableHead className="text-right">Money in</TableHead>
              <TableHead className="text-right">{subtype === "credit_card" ? "Owed" : "Balance"}</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="font-medium">
              <TableCell>{from}</TableCell>
              <TableCell colSpan={4}>Opening balance</TableCell>
              <TableCell className="text-right">
                <Money value={shown(opening)} currency={currency} />
              </TableCell>
              <TableCell />
            </TableRow>
            {rows.map(({ line: l, balance }) => {
              return (
                <TableRow key={l.journal_line_id}>
                  <TableCell className="tabular-nums">{l.entry_date}</TableCell>
                  <TableCell>
                    <Link className="hover:underline" href={documentHref(orgSlug, l.document_type, l.document_id)}>
                      {l.number ?? DOCUMENT_TYPE_LABELS[l.document_type]}
                      {l.entry_kind === "reversal" ? " (reversal)" : ""}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-72 truncate text-muted-foreground">{[l.contact_name, l.description].filter(Boolean).join(" · ")}</TableCell>
                  <TableCell className="text-right">{toDecimal(l.credit).isZero() ? null : <Money value={l.credit} currency={currency} />}</TableCell>
                  <TableCell className="text-right">{toDecimal(l.debit).isZero() ? null : <Money value={l.debit} currency={currency} />}</TableCell>
                  <TableCell className="text-right">
                    <Money value={shown(balance)} currency={currency} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{l.is_reconciled ? "Reconciled" : l.is_matched ? "On statement" : ""}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { LockIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listAccounts } from "@/features/accountant/accounts/queries";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, SUBTYPE_LABELS, isDebitNormal } from "@/features/accountant/accounts/schemas";
import { AccountDialog } from "@/features/accountant/accounts/components/account-dialog";
import { AccountRowActions } from "@/features/accountant/accounts/components/account-row-actions";

export const metadata: Metadata = { title: "Chart of accounts" };

export default async function AccountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ archived?: string }>;
}) {
  const [{ orgSlug }, { archived }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.chartOfAccounts);
  const accounts = await listAccounts(context.organization.id);
  const showArchived = archived === "1";
  const visible = accounts.filter((a) => showArchived || a.isActive);
  const canManage = can(context, "accountant.accounts.manage");
  const currency = context.organization.base_currency;
  const codeById = new Map(accounts.map((a) => [a.id, a.code]));

  return (
    <>
      <PageHeader
        title="Chart of accounts"
        description="Balances come straight from posted journal lines."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={showArchived ? "?" : "?archived=1"}>{showArchived ? "Hide archived" : "Show archived"}</Link>
            </Button>
            {canManage ? (
              <AccountDialog
                orgSlug={orgSlug}
                accounts={accounts}
                trigger={
                  <Button>
                    <PlusIcon />
                    New account
                  </Button>
                }
              />
            ) : null}
          </>
        }
      />

      <div className="space-y-8">
        {ACCOUNT_TYPES.map((type) => {
          const rows = visible.filter((a) => a.accountType === type);
          if (rows.length === 0) return null;
          return (
            <section key={type}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{ACCOUNT_TYPE_LABELS[type]}</h2>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead className="hidden md:table-cell">Type</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      {canManage ? <TableHead className="w-28" /> : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((a) => {
                      const balance = isDebitNormal(a.accountType) ? toDecimal(a.balance) : toDecimal(a.balance).neg();
                      return (
                        <TableRow key={a.id} className={cn(!a.isActive && "text-muted-foreground")}>
                          <TableCell className="font-mono text-xs">{a.code}</TableCell>
                          <TableCell>
                            <div className={cn("flex flex-wrap items-center gap-2", a.parentId && "pl-4")}>
                              {a.parentId ? <span className="text-xs text-muted-foreground">{codeById.get(a.parentId)} ›</span> : null}
                              <span>{a.name}</span>
                              {a.systemKey ? (
                                <span title="Used by LedgerFlow for automatic postings">
                                  <LockIcon className="size-3 text-muted-foreground" />
                                </span>
                              ) : null}
                              {!a.isActive ? <Badge variant="outline">Archived</Badge> : null}
                            </div>
                          </TableCell>
                          <TableCell className="hidden text-muted-foreground md:table-cell">{SUBTYPE_LABELS[a.accountSubtype]}</TableCell>
                          <TableCell className="text-right">
                            <Money value={balance} currency={currency} blankZero />
                          </TableCell>
                          {canManage ? (
                            <TableCell>
                              <AccountRowActions orgSlug={orgSlug} account={a} accounts={accounts} />
                            </TableCell>
                          ) : null}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

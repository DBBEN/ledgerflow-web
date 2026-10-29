import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { cn } from "@/lib/utils";
import { listJournals } from "@/features/accountant/journals/queries";

export const metadata: Metadata = { title: "Manual journals" };

const FILTERS = [
  { key: undefined, label: "All" },
  { key: "draft", label: "Drafts" },
  { key: "posted", label: "Posted" },
  { key: "void", label: "Void" },
] as const;

export default async function JournalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ orgSlug }, { status }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.journals);
  const filter = FILTERS.find((f) => f.key === status)?.key;
  const journals = await listJournals(context.organization.id, filter);
  const base = `/o/${orgSlug}/accountant/journals`;
  const canCreate = can(context, "accountant.journals.create");

  return (
    <>
      <PageHeader
        title="Manual journals"
        description="Adjustments, accruals and other entries that don't come from a document."
        actions={
          canCreate ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                New journal
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex gap-1" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <Link
            key={f.label}
            href={f.key ? `${base}?status=${f.key}` : base}
            role="tab"
            aria-selected={filter === f.key}
            className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-muted", filter === f.key && "bg-muted font-medium")}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {journals.length === 0 ? (
        <EmptyState
          title="No journals here"
          description="Manual journals post directly to the ledger. Debits must equal credits."
          action={
            canCreate ? (
              <Button asChild>
                <Link href={`${base}/new`}>Create a journal</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Date</TableHead>
                <TableHead className="w-32">Number</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {journals.map((j) => (
                <TableRow key={j.id} className="relative">
                  <TableCell>{j.documentDate}</TableCell>
                  <TableCell className="font-mono text-xs">
                    <Link href={`${base}/${j.id}`} className="after:absolute after:inset-0 hover:underline">
                      {j.number ?? "Draft"}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-80 truncate">{j.reference ?? j.notes ?? ""}</TableCell>
                  <TableCell>
                    <StatusBadge status={j.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={j.total} currency={context.organization.base_currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

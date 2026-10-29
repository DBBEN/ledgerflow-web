import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { cn } from "@/lib/utils";
import { purchaseKind } from "@/features/purchases/kinds";
import { listPurchaseDocuments } from "@/features/purchases/documents/queries";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  return { title: purchaseKind((await params).kind)?.plural ?? "Purchases" };
}

const FILTERS: Record<string, { key?: string; label: string }[]> = {
  bill: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "unpaid", label: "Unpaid" }, { key: "overdue", label: "Overdue" }, { key: "paid", label: "Paid" }, { key: "void", label: "Void" }],
  purchase_order: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "open", label: "Issued" }, { key: "closed", label: "Closed" }],
  expense: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "posted", label: "Posted" }, { key: "void", label: "Void" }],
  vendor_credit: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "open", label: "Open" }, { key: "closed", label: "Closed" }, { key: "void", label: "Void" }],
};

export default async function PurchaseDocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; kind: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ orgSlug, kind: segment }, { status }] = await Promise.all([params, searchParams]);
  const kind = purchaseKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const filters = FILTERS[kind.type];
  const active = filters.find((f) => f.key === status)?.key;
  const docs = await listPurchaseDocuments(context.organization.id, kind.type, { status: active });
  const base = `/o/${orgSlug}/purchases/${kind.segment}`;
  const canCreate = can(context, "purchases.documents.create");
  const showBalance = kind.type === "bill" || kind.type === "vendor_credit";

  return (
    <>
      <PageHeader
        title={kind.plural}
        actions={
          canCreate ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                New {kind.label.toLowerCase()}
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap gap-1" role="tablist" aria-label="Filter">
        {filters.map((f) => (
          <Link
            key={f.label}
            href={f.key ? `${base}?status=${f.key}` : base}
            role="tab"
            aria-selected={active === f.key}
            className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-muted", active === f.key && "bg-muted font-medium")}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {docs.length === 0 ? (
        <EmptyState
          title={`No ${kind.plural.toLowerCase()} here`}
          action={
            canCreate ? (
              <Button asChild>
                <Link href={`${base}/new`}>{kind.type === "expense" ? "Record an expense" : `Create a ${kind.label.toLowerCase()}`}</Link>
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
                <TableHead>{kind.type === "expense" ? "Vendor / paid through" : "Vendor"}</TableHead>
                {kind.type === "bill" ? <TableHead className="hidden w-28 md:table-cell">Due</TableHead> : null}
                <TableHead className="hidden lg:table-cell">Reference</TableHead>
                <TableHead className="w-32">Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                {showBalance ? <TableHead className="hidden text-right sm:table-cell">{kind.type === "bill" ? "Balance" : "Credit left"}</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id} className="relative">
                  <TableCell>{d.document_date}</TableCell>
                  <TableCell className="font-mono text-xs">
                    <Link href={`${base}/${d.id}`} className="after:absolute after:inset-0 hover:underline">
                      {d.number ?? "Draft"}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {d.contacts?.display_name ?? <span className="text-muted-foreground">—</span>}
                    {kind.type === "expense" && d.cash_account ? <div className="text-xs text-muted-foreground">{d.cash_account.name}</div> : null}
                  </TableCell>
                  {kind.type === "bill" ? <TableCell className="hidden md:table-cell">{d.due_date}</TableCell> : null}
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{d.reference}</TableCell>
                  <TableCell>
                    <StatusBadge status={d.status} documentType={d.document_type} dueDate={d.due_date} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={d.total} currency={d.currency_code} />
                  </TableCell>
                  {showBalance ? (
                    <TableCell className="hidden text-right sm:table-cell">
                      <Money value={d.status === "draft" ? 0 : d.balance_due} currency={d.currency_code} blankZero />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

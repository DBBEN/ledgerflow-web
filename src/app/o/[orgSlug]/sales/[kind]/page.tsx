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
import { salesKind } from "@/features/sales/documents/kinds";
import { listSalesDocuments } from "@/features/sales/documents/queries";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  return { title: salesKind((await params).kind)?.plural ?? "Sales" };
}

const FILTERS: Record<string, { key?: string; label: string }[]> = {
  invoice: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "unpaid", label: "Unpaid" }, { key: "overdue", label: "Overdue" }, { key: "paid", label: "Paid" }, { key: "void", label: "Void" }],
  sales_receipt: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "paid", label: "Paid" }, { key: "void", label: "Void" }],
  quote: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "open", label: "Sent" }, { key: "accepted", label: "Accepted" }, { key: "closed", label: "Converted" }],
  sales_order: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "open", label: "Confirmed" }, { key: "closed", label: "Closed" }],
  credit_note: [{ label: "All" }, { key: "draft", label: "Drafts" }, { key: "pending_approval", label: "Awaiting approval" }, { key: "open", label: "Open" }, { key: "closed", label: "Closed" }, { key: "void", label: "Void" }],
};

export default async function SalesDocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; kind: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ orgSlug, kind: segment }, { status }] = await Promise.all([params, searchParams]);
  const kind = salesKind(segment);
  if (!kind) notFound();
  const context = await getOrgContext(orgSlug);
  const filters = FILTERS[kind.type];
  const active = filters.find((f) => f.key === status)?.key;
  const docs = await listSalesDocuments(context.organization.id, kind.type, { status: active });
  const base = `/o/${orgSlug}/sales/${kind.segment}`;
  const canCreate = can(context, "sales.documents.create");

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
                <Link href={`${base}/new`}>Create a {kind.label.toLowerCase()}</Link>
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
                <TableHead>Customer</TableHead>
                {kind.type === "invoice" || kind.type === "sales_order" ? (
                  <TableHead className="hidden w-28 md:table-cell">{kind.type === "invoice" ? "Due" : "Expected"}</TableHead>
                ) : null}
                <TableHead className="w-32">Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                {kind.type !== "quote" && kind.type !== "sales_order" && kind.type !== "sales_receipt" ? <TableHead className="hidden text-right sm:table-cell">{kind.type === "invoice" ? "Balance" : "Credit left"}</TableHead> : null}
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
                  <TableCell>{d.contacts?.display_name ?? (d.document_type === "sales_receipt" ? <span className="text-muted-foreground">Walk-in</span> : null)}</TableCell>
                  {kind.type === "invoice" || kind.type === "sales_order" ? <TableCell className="hidden md:table-cell">{d.due_date}</TableCell> : null}
                  <TableCell>
                    <StatusBadge status={d.status} documentType={d.document_type} dueDate={d.due_date} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={d.total} currency={d.currency_code} />
                  </TableCell>
                  {kind.type !== "quote" && kind.type !== "sales_order" && kind.type !== "sales_receipt" ? (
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

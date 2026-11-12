import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { getStockDocument, getStockFormLookups } from "./queries";
import { emptyStockLine, MOVEMENT_LABELS, STOCK_KINDS, type StockDocumentInput, type StockDocumentType } from "./schemas";
import { StockDocumentForm } from "./components/stock-document-form";
import { VoidStockButton } from "./components/void-stock-button";

type Params = Promise<{ orgSlug: string; documentId?: string }>;
const qty = (v: string) => (v.includes(".") ? v.replace(/\.?0+$/, "") : v);

export async function StockDocumentList({ params, type }: { params: Params; type: StockDocumentType }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const kind = STOCK_KINDS[type];
  const supabase = await createClient();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, number, document_date, reference, status, total::text, fleet_assets(name), document_lines(warehouse_id, to_warehouse_id, from:warehouses!document_lines_warehouse_fk(name), to:warehouses!document_lines_to_warehouse_fk(name))")
    .eq("organization_id", context.organization.id)
    .eq("document_type", type)
    .order("document_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  const base = `/o/${orgSlug}/inventory/${kind.segment}`;
  const transfer = type === "transfer_order";
  return (
    <>
      <PageHeader
        title={kind.plural}
        description={transfer ? "Stock moved between warehouses and locations." : "Stock counted, found, damaged or written off."}
        actions={
          can(context, "inventory.stock.manage") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                New {kind.label.toLowerCase()}
              </Link>
            </Button>
          ) : null
        }
      />
      {!docs?.length ? (
        <EmptyState title={`No ${kind.plural.toLowerCase()} yet`} description={transfer ? "Move stock from one warehouse to another." : "Record stock counts and write-offs."} />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="hidden md:table-cell">{transfer ? "From → To" : "Warehouse"}</TableHead>
                <TableHead className="hidden sm:table-cell">Reference</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => {
                const first = d.document_lines[0];
                return (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link href={`${base}/${d.id}`} className="font-medium hover:underline">
                        {d.number ?? "Draft"}
                      </Link>
                    </TableCell>
                    <TableCell>{d.document_date}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      {first?.from?.name}
                      {transfer ? ` → ${first?.to?.name ?? ""}` : ""}
                      {transfer && d.fleet_assets ? <span className="text-muted-foreground"> · {d.fleet_assets.name}</span> : null}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{d.reference ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge status={d.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={d.total} currency={context.organization.base_currency} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

export async function NewStockDocument({ params, type }: { params: Params; type: StockDocumentType }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "inventory.stock.manage")) notFound();
  const lookups = await getStockFormLookups(context.organization.id);
  const defaults: StockDocumentInput = {
    documentType: type,
    documentDate: new Date().toISOString().slice(0, 10),
    reference: "",
    notes: "",
    warehouseId: lookups.warehouses.find((w) => w.is_default)?.id ?? "",
    toWarehouseId: "",
    vehicleId: "",
    accountId: lookups.adjustmentAccountId,
    lines: [emptyStockLine()],
  };
  return (
    <>
      <PageHeader title={`New ${STOCK_KINDS[type].label.toLowerCase()}`} />
      <StockDocumentForm orgSlug={orgSlug} defaultValues={defaults} lookups={lookups} />
    </>
  );
}

export async function EditStockDocument({ params, type }: { params: Params; type: StockDocumentType }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  if (!can(context, "inventory.stock.manage") || !documentId) notFound();
  const [detail, lookups] = await Promise.all([getStockDocument(orgId, documentId), getStockFormLookups(orgId)]);
  if (!detail || detail.doc.document_type !== type || detail.doc.status === "void") notFound();
  const { doc, lines } = detail;
  const defaults: StockDocumentInput = {
    documentType: type,
    documentDate: doc.document_date,
    reference: doc.reference ?? "",
    notes: doc.notes ?? "",
    warehouseId: lines[0]?.warehouse_id ?? "",
    toWarehouseId: lines[0]?.to_warehouse_id ?? "",
    vehicleId: doc.vehicle_id ?? "",
    accountId: lines[0]?.account_id ?? "",
    lines: lines.map((l) => ({
      itemId: l.item_id ?? "",
      quantity: qty(l.quantity ?? "1"),
      direction: (l.stock_direction as "in" | "out" | null) ?? "out",
      unitCost: l.unit_price ? qty(l.unit_price) : "",
      description: l.description ?? "",
    })),
  };
  return (
    <>
      <PageHeader title={`Edit ${doc.number}`} description="Saving reverses the original and posts the new version." />
      <StockDocumentForm orgSlug={orgSlug} documentId={doc.id} defaultValues={defaults} lookups={lookups} />
    </>
  );
}

export async function StockDocumentPage({ params, type }: { params: Params; type: StockDocumentType }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  if (!documentId) notFound();
  const [detail, entries, attachments] = await Promise.all([
    getStockDocument(orgId, documentId),
    getLedgerEntries(orgId, documentId),
    listAttachments(orgId, documentId),
  ]);
  if (!detail || detail.doc.document_type !== type) notFound();
  const { doc, lines, movements } = detail;
  const kind = STOCK_KINDS[type];
  const base = `/o/${orgSlug}/inventory/${kind.segment}`;
  const transfer = type === "transfer_order";
  const canManage = can(context, "inventory.stock.manage");
  const currency = context.organization.base_currency;
  const current = movements.filter((m) => m.journal_entry_id === doc.current_entry_id);

  return (
    <>
      <Link href={base} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        {kind.plural}
      </Link>
      <PageHeader
        title={doc.number ?? kind.label}
        description={`${kind.label} · ${doc.document_date}${doc.reference ? ` · ${doc.reference}` : ""}`}
        actions={
          <>
            <StatusBadge status={doc.status} />
            {canManage && doc.status !== "void" ? (
              <>
                <Button variant="outline" asChild>
                  <Link href={`${base}/${doc.id}/edit`}>
                    <PencilIcon />
                    Edit
                  </Link>
                </Button>
                <VoidStockButton orgSlug={orgSlug} documentId={doc.id} label={kind.label.toLowerCase()} />
              </>
            ) : null}
          </>
        }
      />
      {doc.status === "void" && doc.void_reason ? <p className="mb-4 text-sm text-muted-foreground">Void reason: {doc.void_reason}</p> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {transfer ? `${lines[0]?.from?.name ?? ""} → ${lines[0]?.to?.name ?? ""}` : (lines[0]?.from?.name ?? "Items")}
                {transfer && doc.fleet_assets ? (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {doc.fleet_assets.name}
                    {doc.fleet_assets.plate_number ? ` (${doc.fleet_assets.plate_number})` : ""}
                  </span>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    {!transfer ? <TableHead>Change</TableHead> : null}
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {current
                    .filter((m) => !transfer || Number(m.quantity) < 0)
                    .map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>{m.items?.name}</TableCell>
                        {!transfer ? <TableCell>{Number(m.quantity) > 0 ? "Added" : "Removed"}</TableCell> : null}
                        <TableCell className="text-right">{qty(m.quantity.replace("-", ""))}</TableCell>
                        <TableCell className="text-right">
                          <Money value={m.total_cost.replace("-", "")} currency={currency} />
                        </TableCell>
                      </TableRow>
                    ))}
                  {!current.length
                    ? lines.map((l) => (
                        <TableRow key={l.line_no}>
                          <TableCell>{l.items?.name}</TableCell>
                          {!transfer ? <TableCell>{l.stock_direction === "in" ? "Add" : "Remove"}</TableCell> : null}
                          <TableCell className="text-right">{qty(l.quantity ?? "")}</TableCell>
                          <TableCell className="text-right text-muted-foreground">—</TableCell>
                        </TableRow>
                      ))
                    : null}
                </TableBody>
              </Table>
              {doc.notes ? <p className="mt-4 text-sm text-muted-foreground">{doc.notes}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ledger entries</CardTitle>
            </CardHeader>
            <CardContent>
              <LedgerEntries entries={entries} currency={currency} />
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} attachments={attachments} canAttach={can(context, "attachments.files.manage")} />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Stock movements</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                {movements.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2">
                    <span>
                      {MOVEMENT_LABELS[m.kind] ?? m.kind} · {m.warehouses?.name}
                    </span>
                    <span className={Number(m.quantity) < 0 ? "text-destructive" : ""}>{qty(m.quantity)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { getLedgerEntries } from "@/features/accountant/journals/queries";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { getProductionLookups } from "./queries";
import type { BomInput, ProductionOrderInput } from "./schemas";
import { BomForm } from "./components/bom-form";
import { ProductionOrderForm } from "./components/production-order-form";
import { ProductionActions } from "./components/production-actions";

type Params = Promise<{ orgSlug: string; bomId?: string; documentId?: string }>;
const qty = (v: string | null) => (v ? toDecimal(v).toString() : "");

export async function BomList({ params }: { params: Params }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data: boms } = await supabase
    .from("boms")
    .select("id, name, output_quantity::text, is_default, is_active, items(name, unit), bom_components(id), bom_operations(id)")
    .eq("organization_id", context.organization.id)
    .order("is_active", { ascending: false })
    .order("name");
  const canManage = can(context, "inventory.production.manage");
  return (
    <>
      <PageHeader
        title="BOMs"
        description="Bills of materials: what goes into each item you make, and the process steps."
        actions={
          canManage ? (
            <Button asChild>
              <Link href={`/o/${orgSlug}/inventory/boms/new`}>
                <PlusIcon />
                New BOM
              </Link>
            </Button>
          ) : null
        }
      />
      {!boms?.length ? (
        <EmptyState title="No BOMs yet" description="Mark an item as Made and Track inventory, then list its materials and steps here." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>BOM</TableHead>
                <TableHead className="text-right">Makes</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Materials</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Steps</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {boms.map((b) => (
                <TableRow key={b.id} className={b.is_active ? undefined : "text-muted-foreground"}>
                  <TableCell className="font-medium">{b.items?.name}</TableCell>
                  <TableCell>
                    {canManage ? (
                      <Link href={`/o/${orgSlug}/inventory/boms/${b.id}`} className="hover:underline">
                        {b.name}
                      </Link>
                    ) : (
                      b.name
                    )}{" "}
                    {b.is_default ? <Badge variant="secondary">Default</Badge> : null}
                    {!b.is_active ? <Badge variant="outline">Inactive</Badge> : null}
                  </TableCell>
                  <TableCell className="text-right">
                    {qty(b.output_quantity)} {b.items?.unit ?? ""}
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{b.bom_components.length}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{b.bom_operations.length}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

export async function BomPage({ params }: { params: Params }) {
  const { orgSlug, bomId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "inventory.production.manage")) notFound();
  const orgId = context.organization.id;
  const lookups = await getProductionLookups(orgId);
  let defaults: BomInput = {
    itemId: "",
    name: "Standard",
    outputQuantity: "1",
    isDefault: false,
    isActive: true,
    notes: "",
    components: [{ itemId: "", quantity: "1" }],
    operations: [],
  };
  let title = "New BOM";
  if (bomId) {
    const supabase = await createClient();
    const { data: bom } = await supabase
      .from("boms")
      .select("id, item_id, name, output_quantity::text, is_default, is_active, notes, items(name), bom_components(item_id, quantity::text, line_no), bom_operations(process_id, machine_id, quantity::text, line_no)")
      .eq("organization_id", orgId)
      .eq("id", bomId)
      .maybeSingle();
    if (!bom) notFound();
    title = `${bom.items?.name ?? "BOM"} — ${bom.name}`;
    defaults = {
      itemId: bom.item_id,
      name: bom.name,
      outputQuantity: qty(bom.output_quantity),
      isDefault: bom.is_default,
      isActive: bom.is_active,
      notes: bom.notes ?? "",
      components: [...bom.bom_components].sort((a, b) => a.line_no - b.line_no).map((c) => ({ itemId: c.item_id, quantity: qty(c.quantity) })),
      operations: [...bom.bom_operations]
        .sort((a, b) => a.line_no - b.line_no)
        .map((o) => ({ processId: o.process_id, machineId: o.machine_id ?? "", quantity: qty(o.quantity) })),
    };
  }
  return (
    <>
      <PageHeader title={title} />
      <BomForm orgSlug={orgSlug} bomId={bomId} defaultValues={defaults} lookups={lookups} currency={context.organization.base_currency} />
    </>
  );
}

export async function ProductionList({ params }: { params: Params }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data: docs } = await supabase
    .from("documents")
    .select("id, number, document_date, reference, status, total::text, boms(name, items(name, unit)), document_lines(quantity::text, stock_direction, line_no)")
    .eq("organization_id", context.organization.id)
    .eq("document_type", "assembly_order")
    .order("document_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  const base = `/o/${orgSlug}/inventory/production`;
  return (
    <>
      <PageHeader
        title="Production"
        description="Production orders: plan what to make, then complete them to use the materials and add the finished goods to stock."
        actions={
          can(context, "inventory.production.manage") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon />
                New production order
              </Link>
            </Button>
          ) : null
        }
      />
      {!docs?.length ? (
        <EmptyState title="No production orders yet" description="Make items from their BOMs." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => {
                const output = d.document_lines.find((l) => l.stock_direction === "in");
                return (
                  <TableRow key={d.id}>
                    <TableCell>
                      <Link href={`${base}/${d.id}`} className="font-medium hover:underline">
                        {d.number ?? "Planned"}
                      </Link>
                    </TableCell>
                    <TableCell>{d.document_date}</TableCell>
                    <TableCell>{d.boms?.items?.name}</TableCell>
                    <TableCell className="text-right">
                      {qty(output?.quantity ?? null)} {d.boms?.items?.unit ?? ""}
                    </TableCell>
                    <TableCell>{d.status === "draft" ? <Badge variant="outline">Planned</Badge> : <StatusBadge status={d.status} />}</TableCell>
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

async function loadOrder(orgId: string, documentId: string) {
  const supabase = await createClient();
  const [{ data: doc }, { data: lines }, { data: movements }] = await Promise.all([
    supabase
      .from("documents")
      .select("id, document_type, number, status, document_date, reference, notes, total::text, void_reason, bom_id, current_entry_id, boms(name, items(name, unit))")
      .eq("organization_id", orgId)
      .eq("id", documentId)
      .maybeSingle(),
    supabase
      .from("document_lines")
      .select("line_no, item_id, description, quantity::text, unit_price::text, line_amount::text, stock_direction, warehouse_id, process_id, machine_id, items(name, unit), processes(cost_basis, unit), fleet_assets(name), warehouses!document_lines_warehouse_fk(name)")
      .eq("organization_id", orgId)
      .eq("document_id", documentId)
      .order("line_no"),
    supabase.from("stock_movements").select("item_id, total_cost::text, journal_entry_id").eq("organization_id", orgId).eq("document_id", documentId),
  ]);
  if (!doc || doc.document_type !== "assembly_order") return null;
  return { doc, lines: lines ?? [], movements: movements ?? [] };
}

export async function NewProductionOrder({ params }: { params: Params }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "inventory.production.manage")) notFound();
  const lookups = await getProductionLookups(context.organization.id);
  const main = lookups.warehouses.find((w) => w.is_default)?.id ?? "";
  const defaults: ProductionOrderInput = {
    documentDate: new Date().toISOString().slice(0, 10),
    reference: "",
    notes: "",
    bomId: "",
    quantity: "1",
    warehouseId: main,
    outputWarehouseId: main,
    components: [],
    operations: [],
  };
  return (
    <>
      <PageHeader title="New production order" />
      <ProductionOrderForm orgSlug={orgSlug} defaultValues={defaults} lookups={lookups} currency={context.organization.base_currency} />
    </>
  );
}

export async function EditProductionOrder({ params }: { params: Params }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "inventory.production.manage") || !documentId) notFound();
  const orgId = context.organization.id;
  const [order, lookups] = await Promise.all([loadOrder(orgId, documentId), getProductionLookups(orgId)]);
  if (!order || order.doc.status === "void") notFound();
  const { doc, lines } = order;
  const output = lines.find((l) => l.stock_direction === "in");
  const materials = lines.filter((l) => l.stock_direction === "out");
  const defaults: ProductionOrderInput = {
    documentDate: doc.document_date,
    reference: doc.reference ?? "",
    notes: doc.notes ?? "",
    bomId: doc.bom_id ?? "",
    quantity: qty(output?.quantity ?? "1"),
    warehouseId: materials[0]?.warehouse_id ?? output?.warehouse_id ?? "",
    outputWarehouseId: output?.warehouse_id ?? "",
    components: materials.map((l) => ({ itemId: l.item_id ?? "", quantity: qty(l.quantity) })),
    operations: lines.filter((l) => l.process_id).map((l) => ({ processId: l.process_id!, machineId: l.machine_id ?? "", quantity: qty(l.quantity) })),
  };
  return (
    <>
      <PageHeader
        title={`Edit ${doc.number ?? "planned order"}`}
        description={doc.status === "posted" ? "Saving reverses the original and posts the new version." : undefined}
      />
      <ProductionOrderForm
        orgSlug={orgSlug}
        documentId={doc.id}
        completed={doc.status === "posted"}
        defaultValues={defaults}
        lookups={lookups}
        currency={context.organization.base_currency}
      />
    </>
  );
}

export async function ProductionOrderPage({ params }: { params: Params }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  if (!documentId) notFound();
  const [order, entries, attachments] = await Promise.all([loadOrder(orgId, documentId), getLedgerEntries(orgId, documentId), listAttachments(orgId, documentId)]);
  if (!order) notFound();
  const { doc, lines, movements } = order;
  const currency = context.organization.base_currency;
  const base = `/o/${orgSlug}/inventory/production`;
  const current = movements.filter((m) => m.journal_entry_id === doc.current_entry_id);
  const costOf = (itemId: string | null) => current.find((m) => m.item_id === itemId)?.total_cost.replace("-", "") ?? null;
  const output = lines.find((l) => l.stock_direction === "in");
  const materials = lines.filter((l) => l.stock_direction === "out");
  const steps = lines.filter((l) => l.process_id);
  const canManage = can(context, "inventory.production.manage");
  const stepsTotal = steps.reduce((s, l) => s.plus(l.line_amount ?? "0"), toDecimal(0));

  return (
    <>
      <Link href={base} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        Production
      </Link>
      <PageHeader
        title={doc.number ?? "Planned production"}
        description={`${qty(output?.quantity ?? null)} × ${doc.boms?.items?.name ?? ""} (${doc.boms?.name ?? ""}) · ${doc.document_date}${doc.reference ? ` · ${doc.reference}` : ""}`}
        actions={
          <>
            {doc.status === "draft" ? <Badge variant="outline">Planned</Badge> : <StatusBadge status={doc.status} />}
            {canManage && doc.status !== "void" ? (
              <>
                <Button variant="outline" asChild>
                  <Link href={`${base}/${doc.id}/edit`}>
                    <PencilIcon />
                    Edit
                  </Link>
                </Button>
                <ProductionActions orgSlug={orgSlug} documentId={doc.id} status={doc.status} />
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
              <CardTitle className="text-base">Materials · from {materials[0]?.warehouses?.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Material</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {materials.map((l) => (
                    <TableRow key={l.line_no}>
                      <TableCell>{l.items?.name}</TableCell>
                      <TableCell className="text-right">
                        {qty(l.quantity)} {l.items?.unit ?? ""}
                      </TableCell>
                      <TableCell className="text-right">{costOf(l.item_id) ? <Money value={costOf(l.item_id)!} currency={currency} /> : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Process steps</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Process</TableHead>
                    <TableHead className="hidden sm:table-cell">Machine</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {steps.map((l) => (
                    <TableRow key={l.line_no}>
                      <TableCell>{l.description}</TableCell>
                      <TableCell className="hidden sm:table-cell">{l.fleet_assets?.name ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        {l.processes?.cost_basis === "fixed" ? "once" : `${qty(l.quantity)} ${l.processes?.cost_basis === "per_hour" ? "h" : (l.processes?.unit ?? "")}`}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={l.unit_price ?? "0"} currency={currency} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={l.line_amount ?? "0"} currency={currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4}>Process cost</TableCell>
                    <TableCell className="text-right">
                      <Money value={stepsTotal.toString()} currency={currency} />
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </CardContent>
          </Card>
          {doc.status !== "draft" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Ledger entries</CardTitle>
              </CardHeader>
              <CardContent>
                <LedgerEntries entries={entries} currency={currency} />
              </CardContent>
            </Card>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Finished goods</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span>{output?.items?.name}</span>
                <span>
                  {qty(output?.quantity ?? null)} {output?.items?.unit ?? ""}
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Into</span>
                <span>{output?.warehouses?.name}</span>
              </div>
              {doc.status !== "draft" && output ? (
                <div className="flex justify-between font-medium">
                  <span>Cost</span>
                  <Money value={doc.total} currency={currency} />
                </div>
              ) : null}
            </CardContent>
          </Card>
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={doc.id} attachments={attachments} canAttach={can(context, "attachments.files.manage")} />
        </div>
      </div>
    </>
  );
}

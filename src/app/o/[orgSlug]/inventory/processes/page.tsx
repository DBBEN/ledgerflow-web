import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { COST_BASIS_LABELS, type CostBasis } from "@/features/inventory/processes/schemas";
import { ProcessDialog } from "@/features/inventory/processes/components/process-dialog";

export const metadata: Metadata = { title: "Processes" };

export default async function ProcessesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data: processes } = await supabase
    .from("processes")
    .select("id, name, description, cost_basis, rate::text, unit, is_active")
    .eq("organization_id", context.organization.id)
    .order("is_active", { ascending: false })
    .order("name");
  const canManage = can(context, "inventory.production.manage");
  const currency = context.organization.base_currency;

  return (
    <>
      <PageHeader
        title="Processes"
        description="Work done to make items, such as 3D printing or CNC cutting, costed per hour, per unit of material or per run."
        actions={
          canManage ? (
            <ProcessDialog
              orgSlug={orgSlug}
              trigger={
                <Button>
                  <PlusIcon />
                  New process
                </Button>
              }
            />
          ) : null
        }
      />
      {!processes?.length ? (
        <EmptyState title="No processes yet" description="Add the processes your production uses; BOMs use them to cost what you make." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Process</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                {canManage ? <TableHead className="w-20" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {processes.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">
                      {p.name} {p.is_active ? null : <Badge variant="outline">Inactive</Badge>}
                    </div>
                    {p.description ? <div className="text-xs text-muted-foreground">{p.description}</div> : null}
                  </TableCell>
                  <TableCell>{COST_BASIS_LABELS[p.cost_basis as CostBasis]}</TableCell>
                  <TableCell className="text-right">
                    <Money value={p.rate} currency={currency} />
                    <span className="text-xs text-muted-foreground">
                      {p.cost_basis === "per_hour" ? " / hr" : p.cost_basis === "per_unit" ? ` / ${p.unit}` : " / run"}
                    </span>
                  </TableCell>
                  {canManage ? (
                    <TableCell className="text-right">
                      <ProcessDialog
                        orgSlug={orgSlug}
                        processId={p.id}
                        defaultValues={{
                          name: p.name,
                          description: p.description ?? "",
                          costBasis: p.cost_basis as CostBasis,
                          rate: p.rate,
                          unit: p.unit ?? "",
                          isActive: p.is_active,
                        }}
                        trigger={
                          <Button variant="ghost" size="sm">
                            Edit
                          </Button>
                        }
                      />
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

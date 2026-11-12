import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { emptyFleetAsset, FLEET_STATUS_LABELS, type FleetKind, type FleetStatus } from "@/features/inventory/fleet/schemas";
import { FleetAssetDialog } from "@/features/inventory/fleet/components/fleet-asset-dialog";

export const metadata: Metadata = { title: "Fleet" };

export default async function FleetPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: assets }, { data: processes }] = await Promise.all([
    supabase
      .from("fleet_assets")
      .select("id, kind, name, status, plate_number, driver_name, capacity, process_id, hourly_rate::text, notes, processes(name, rate::text)")
      .eq("organization_id", orgId)
      .order("name"),
    supabase.from("processes").select("id, name").eq("organization_id", orgId).eq("is_active", true).order("name"),
  ]);
  const canManage = can(context, "inventory.fleet.manage");
  const currency = context.organization.base_currency;
  const list = assets ?? [];
  const dialog = (kind: FleetKind, asset?: (typeof list)[number]) => (
    <FleetAssetDialog
      orgSlug={orgSlug}
      assetId={asset?.id}
      processes={processes ?? []}
      defaultValues={
        asset
          ? {
              kind,
              name: asset.name,
              status: asset.status as FleetStatus,
              plateNumber: asset.plate_number ?? "",
              driverName: asset.driver_name ?? "",
              capacity: asset.capacity ?? "",
              processId: asset.process_id ?? "",
              hourlyRate: asset.hourly_rate ?? "",
              notes: asset.notes ?? "",
            }
          : emptyFleetAsset(kind)
      }
      trigger={
        asset ? (
          <Button variant="ghost" size="sm">
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <PlusIcon />
            {kind === "vehicle" ? "New vehicle" : "New machine"}
          </Button>
        )
      }
    />
  );
  const status = (s: string) => (
    <Badge variant={s === "active" ? "secondary" : "outline"}>{FLEET_STATUS_LABELS[s as FleetStatus] ?? s}</Badge>
  );
  const vehicles = list.filter((a) => a.kind === "vehicle");
  const machines = list.filter((a) => a.kind === "machine");

  return (
    <>
      <PageHeader title="Fleet" description="Delivery vehicles used on stock transfers, and the machines and equipment your production runs on." />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vehicles</CardTitle>
            {canManage ? <CardAction>{dialog("vehicle")}</CardAction> : null}
          </CardHeader>
          <CardContent>
            {vehicles.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vehicle</TableHead>
                    <TableHead>Plate</TableHead>
                    <TableHead className="hidden sm:table-cell">Driver</TableHead>
                    <TableHead className="hidden md:table-cell">Capacity</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead className="w-16" /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vehicles.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.name}</TableCell>
                      <TableCell className="font-mono">{v.plate_number ?? "—"}</TableCell>
                      <TableCell className="hidden sm:table-cell">{v.driver_name ?? "—"}</TableCell>
                      <TableCell className="hidden md:table-cell">{v.capacity ?? "—"}</TableCell>
                      <TableCell>{status(v.status)}</TableCell>
                      {canManage ? <TableCell className="text-right">{dialog("vehicle", v)}</TableCell> : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">No vehicles yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Machines and equipment</CardTitle>
            {canManage ? <CardAction>{dialog("machine")}</CardAction> : null}
          </CardHeader>
          <CardContent>
            {machines.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Machine</TableHead>
                    <TableHead>Process</TableHead>
                    <TableHead className="text-right">Hourly rate</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage ? <TableHead className="w-16" /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {machines.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium">{m.name}</TableCell>
                      <TableCell>{m.processes?.name ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        {m.hourly_rate ? <Money value={m.hourly_rate} currency={currency} /> : <span className="text-muted-foreground">Process rate</span>}
                      </TableCell>
                      <TableCell>{status(m.status)}</TableCell>
                      {canManage ? <TableCell className="text-right">{dialog("machine", m)}</TableCell> : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">No machines yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { settingsAccess } from "@/features/settings/sections";
import { createClient } from "@/lib/supabase/server";
import { SequenceRow } from "@/features/settings/components/numbering-form";

export const metadata: Metadata = { title: "Numbering" };

// Document types available so far; the rest appear as their modules ship.
const AVAILABLE = ["journal", "opening_balance"];

export default async function NumberingPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("numbering"));
  const supabase = await createClient();
  const [{ data: sequences }, { data: defaults }] = await Promise.all([
    supabase.from("document_sequences").select("id, document_type, prefix, padding, next_value").eq("organization_id", context.organization.id).is("branch_id", null),
    supabase.from("document_type_defaults").select("document_type, label"),
  ]);
  const labels = new Map((defaults ?? []).map((d) => [d.document_type, d.label]));
  const rows = (sequences ?? []).filter((s) => AVAILABLE.includes(s.document_type));
  const disabled = !can(context, "settings.numbering.manage");

  return (
    <>
      <PageHeader title="Numbering" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Document numbers</CardTitle>
          <CardDescription>
            Numbers are assigned when a document is posted, so drafts never use up a number. Lowering the next number
            skips any numbers already used.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Prefix</TableHead>
                <TableHead>Digits</TableHead>
                <TableHead>Next number</TableHead>
                <TableHead>Preview</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <SequenceRow
                  key={s.id}
                  orgSlug={orgSlug}
                  sequenceId={s.id}
                  label={labels.get(s.document_type) ?? s.document_type}
                  disabled={disabled}
                  defaultValues={{ prefix: s.prefix, padding: s.padding, nextValue: s.next_value }}
                />
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

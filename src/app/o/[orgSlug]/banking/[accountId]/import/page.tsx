import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { ImportStatement } from "@/features/banking/components/import-statement";
import { getBankAccount } from "@/features/banking/queries";

export const metadata: Metadata = { title: "Import statement" };

export default async function ImportStatementPage({ params }: { params: Promise<{ orgSlug: string; accountId: string }> }) {
  const { orgSlug, accountId } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "banking.transactions.manage")) notFound();
  const account = await getBankAccount(context.organization.id, accountId);
  if (!account) notFound();
  const supabase = await createClient();
  const { data: imports } = await supabase
    .from("bank_statement_imports")
    .select("id, file_name, rows_imported, rows_skipped_duplicate, created_at")
    .eq("account_id", accountId)
    .order("created_at", { ascending: false })
    .limit(5);

  return (
    <>
      <Link href={`/o/${orgSlug}/banking/${accountId}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" />
        {account.name}
      </Link>
      <PageHeader title="Import statement" description={`Into ${account.name}. Lines already imported are skipped, so overlapping statements are fine.`} />
      <ImportStatement orgSlug={orgSlug} accountId={accountId} currency={context.organization.base_currency} />
      {imports?.length ? (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Recent imports</h2>
          <ul className="divide-y rounded-lg border text-sm">
            {imports.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span>{i.file_name}</span>
                <span className="text-muted-foreground">
                  {i.rows_imported} imported · {i.rows_skipped_duplicate} already there · {new Date(i.created_at).toLocaleDateString("en-PH")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

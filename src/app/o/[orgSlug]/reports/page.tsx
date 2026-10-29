import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { CATALOG, CATEGORIES } from "@/features/reports/catalog";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "reports.financial.view")) notFound();
  const supabase = await createClient();
  const { data: definitions } = await supabase
    .from("tax_report_definitions")
    .select("key, name, form_code, description")
    .eq("country_code", context.organization.country_code);
  const tax = new Map((definitions ?? []).map((d) => [d.key, d]));

  return (
    <>
      <PageHeader title="Reports" description="Every figure comes from posted journal entries. Filters stay in the link, so a view can be bookmarked or shared." />
      <div className="grid gap-8">
        {CATEGORIES.map((category) => (
          <section key={category.key}>
            <h2 className="mb-3 text-sm font-semibold text-muted-foreground">{category.label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {CATALOG.filter((r) => r.category === category.key).map((r) => {
                const def = r.taxKey ? tax.get(r.taxKey) : undefined;
                return (
                  <Link
                    key={r.key}
                    href={`/o/${orgSlug}${r.href ?? `/reports/${r.key}`}`}
                    className="rounded-lg border p-4 transition-colors hover:border-primary/50 hover:bg-muted/40"
                  >
                    <div className="font-medium">
                      {def?.name ?? r.title}
                      {def?.form_code ? <span className="ml-2 text-xs font-normal text-muted-foreground">{def.form_code}</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{def?.description ?? r.description}</p>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

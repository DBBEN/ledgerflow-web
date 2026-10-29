import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, DownloadIcon, FileTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { listAccounts } from "@/features/accountant/accounts/queries";
import { buildContext, buildReport, reportParams } from "@/features/reports/build";
import { budgetOptions } from "@/features/reports/builders/budget";
import { catalogEntry } from "@/features/reports/catalog";
import { paramsQuery } from "@/features/reports/params";
import { ReportFilters } from "@/features/reports/components/report-filters";
import { ReportNotes, ReportTable } from "@/features/reports/components/report-table";

export async function generateMetadata({ params }: { params: Promise<{ report: string }> }): Promise<Metadata> {
  const { report } = await params;
  return { title: catalogEntry(report)?.title ?? "Report" };
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug, report }, sp] = await Promise.all([params, searchParams]);
  const entry = catalogEntry(report);
  if (!entry) notFound();
  const context = await getOrgContext(orgSlug);
  if (!can(context, "reports.financial.view")) notFound();

  const ctx = await buildContext(context);
  const p = reportParams(entry, ctx, sp);
  const [model, accounts, budgets] = await Promise.all([
    buildReport(entry, ctx, p),
    entry.filters.includes("account") ? listAccounts(context.organization.id) : Promise.resolve(null),
    entry.filters.includes("budget") ? budgetOptions(ctx) : Promise.resolve(undefined),
  ]);
  const query = paramsQuery(p);
  const exportHref = (format: string) => `/api/reports/${orgSlug}/${entry.key}?${query}&format=${format}`;

  return (
    <>
      <Link href={`/o/${orgSlug}/reports`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" />
        Reports
      </Link>
      <PageHeader
        title={model.title}
        description={model.subtitle}
        actions={
          can(context, "reports.financial.export") ? (
            <>
              <Button variant="outline" asChild>
                <a href={exportHref("csv")}>
                  <DownloadIcon />
                  CSV
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={exportHref("pdf")} target="_blank" rel="noreferrer">
                  <FileTextIcon />
                  PDF
                </a>
              </Button>
            </>
          ) : null
        }
      />
      <ReportFilters
        key={query}
        filters={entry.filters}
        params={p}
        groups={entry.groups}
        accounts={accounts?.filter((a) => a.isActive || a.id === p.accountId).map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
        budgets={budgets}
      />
      <ReportTable model={model} />
      <ReportNotes notes={model.notes} />
    </>
  );
}

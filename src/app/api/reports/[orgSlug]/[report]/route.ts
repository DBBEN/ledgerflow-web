import { NextResponse, type NextRequest } from "next/server";
import { can, getOrgContext } from "@/lib/org-context";
import { buildContext, buildReport, reportParams } from "@/features/reports/build";
import { catalogEntry } from "@/features/reports/catalog";
import { reportCsv, reportPdf } from "@/features/reports/export";

export const runtime = "nodejs";

// A report as CSV or PDF, with the same filters as its page (?format=csv|pdf).
export async function GET(request: NextRequest, { params }: { params: Promise<{ orgSlug: string; report: string }> }) {
  const { orgSlug, report } = await params;
  const entry = catalogEntry(report);
  if (!entry) return new NextResponse("Not found", { status: 404 });
  const context = await getOrgContext(orgSlug);
  if (!can(context, "reports.financial.export")) return new NextResponse("Forbidden", { status: 403 });

  const ctx = await buildContext(context);
  const p = reportParams(entry, ctx, request.nextUrl.searchParams);
  const model = await buildReport(entry, ctx, p);
  const period = entry.filters.includes("as_of") ? p.asOf : `${p.range.from}_${p.range.to}`;
  const name = `${orgSlug}-${entry.key}-${period}`;

  if (request.nextUrl.searchParams.get("format") === "pdf") {
    const generatedAt = new Date().toLocaleString("en-PH", { timeZone: context.organization.timezone, dateStyle: "medium", timeStyle: "short" });
    const pdf = await reportPdf(model, context.organization.name, generatedAt);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${name}.pdf"`, "cache-control": "private, no-store" },
    });
  }
  return new NextResponse(reportCsv(model), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "private, no-store" },
  });
}

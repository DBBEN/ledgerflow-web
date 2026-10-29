import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";

// AP aging detail as CSV (one row per open item).
export async function GET(request: NextRequest, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const asOfParam = request.nextUrl.searchParams.get("as_of") ?? "";
  const asOf = /^\d{4}-\d{2}-\d{2}$/.test(asOfParam) ? asOfParam : new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id").eq("slug", orgSlug).maybeSingle();
  if (!org) return new NextResponse("Not found", { status: 404 });

  const { data } = await supabase
    .rpc("ap_aging", { p_organization_id: org.id, p_as_of: asOf })
    .select("contact_name, number, reference, document_type, document_date, due_date, days_overdue, bucket, balance::text");
  const csv = toCsv(
    ["contact_name", "number", "reference", "document_type", "document_date", "due_date", "days_overdue", "bucket", "balance"],
    data ?? [],
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${orgSlug}-ap-aging-${asOf}.csv"`,
    },
  });
}

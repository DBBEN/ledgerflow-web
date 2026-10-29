import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { CONTACT_CSV_COLUMNS } from "@/features/contacts/schemas";
import { ITEM_CSV_COLUMNS } from "@/features/items/schemas";

// CSV export of customers, vendors or items. RLS limits rows to organizations the user belongs to.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ orgSlug: string; entity: string }> }) {
  const { orgSlug, entity } = await params;
  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id").eq("slug", orgSlug).maybeSingle();
  if (!org) return new NextResponse("Not found", { status: 404 });

  let csv: string;
  if (entity === "customers" || entity === "vendors") {
    const { data } = await supabase
      .from("contacts")
      .select("display_name, company_name, entity_type, is_customer, is_vendor, tin, tin_branch_code, vat_status, email, phone, is_withholding_agent, contact_addresses(kind, line1, city, province, postal_code, is_default)")
      .eq("organization_id", org.id)
      .eq(entity === "vendors" ? "is_vendor" : "is_customer", true)
      .order("display_name");
    csv = toCsv(
      CONTACT_CSV_COLUMNS,
      (data ?? []).map((c) => {
        const billing = c.contact_addresses.filter((a) => a.kind === "billing").sort((a, b) => Number(b.is_default) - Number(a.is_default))[0];
        return {
          ...c,
          billing_line1: billing?.line1,
          billing_city: billing?.city,
          billing_province: billing?.province,
          billing_postal_code: billing?.postal_code,
        };
      }),
    );
  } else if (entity === "items") {
    const { data } = await supabase
      .from("items")
      .select("name, sku, item_type, description, unit, sales_price::text, purchase_price::text, sales_account:accounts!items_sales_account_id_organization_id_fkey(code), sales_tax:tax_codes!items_sales_tax_code_id_organization_id_fkey(code)")
      .eq("organization_id", org.id)
      .order("name");
    csv = toCsv(
      ITEM_CSV_COLUMNS,
      (data ?? []).map((i) => ({ ...i, sales_account_code: i.sales_account?.code, sales_tax_code: i.sales_tax?.code })),
    );
  } else {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${orgSlug}-${entity}.csv"`,
    },
  });
}

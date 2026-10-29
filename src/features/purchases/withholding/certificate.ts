import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sum, toDecimal, type Decimal } from "@/lib/money";
import { parseRange } from "@/features/sales/lookups";

export function quarterLabel(from: string) {
  const month = Number(from.slice(5, 7));
  return `Q${Math.ceil(month / 3)} ${from.slice(0, 4)}`;
}

// One issued certificate laid out like BIR Form 2307 Part III: per ATC, the income payments
// of each month of the quarter and the tax withheld. Payor = the organization (its tax
// profile in effect at the end of the quarter); payee = the vendor.
export async function loadIssuedCertificate(certificateId: string) {
  const supabase = await createClient();
  const { data: c } = await supabase
    .from("withholding_certificates")
    .select(
      "id, organization_id, direction, period_from, period_to, status, certificate_no, issued_date, contacts(display_name, company_name, tin, tin_branch_code, contact_addresses(kind, line1, city, province, postal_code, is_default)), withholding_certificate_lines(income_payment::text, tax_withheld::text, tax_codes(code, atc_code, description), documents(document_date), allocations(allocation_date))",
    )
    .eq("id", certificateId)
    .maybeSingle();
  if (!c || c.direction !== "issued") return null;

  const { data: profiles } = await supabase
    .from("tax_profiles")
    .select("effective_during::text, registered_name, registered_address, tin, branch_code")
    .eq("organization_id", c.organization_id)
    .is("branch_id", null);
  const payor = (profiles ?? []).find((p) => {
    const range = parseRange(p.effective_during ?? "");
    return range.from <= c.period_to && (range.to === null || c.period_to < range.to);
  });

  const month = (date: string) => {
    const offset = Number(date.slice(5, 7)) - Number(c.period_from.slice(5, 7));
    return Math.min(Math.max(offset, 0), 2);
  };
  const rows = new Map<string, { atc: string; description: string; months: [Decimal, Decimal, Decimal]; withheld: Decimal }>();
  for (const l of c.withholding_certificate_lines) {
    const atc = l.tax_codes?.atc_code ?? l.tax_codes?.code ?? "";
    const row = rows.get(atc) ?? { atc, description: l.tax_codes?.description ?? "", months: [toDecimal(0), toDecimal(0), toDecimal(0)], withheld: toDecimal(0) };
    const date = l.documents?.document_date ?? l.allocations?.allocation_date ?? c.period_from;
    row.months[month(date)] = row.months[month(date)].plus(toDecimal(l.income_payment));
    row.withheld = row.withheld.plus(toDecimal(l.tax_withheld));
    rows.set(atc, row);
  }
  const lines = [...rows.values()].sort((a, b) => a.atc.localeCompare(b.atc));
  const address = c.contacts?.contact_addresses.filter((a) => a.kind === "billing").sort((a, b) => Number(b.is_default) - Number(a.is_default))[0];

  return {
    id: c.id,
    periodFrom: c.period_from,
    periodTo: c.period_to,
    status: c.status,
    certificateNo: c.certificate_no,
    issuedDate: c.issued_date,
    payee: {
      name: c.contacts?.company_name || c.contacts?.display_name || "",
      tin: c.contacts?.tin ? `${c.contacts.tin}${c.contacts.tin_branch_code ? `-${c.contacts.tin_branch_code}` : ""}` : "",
      address: address ? { line1: address.line1, city: address.city, province: address.province, postal_code: address.postal_code } : {},
    },
    payor: {
      name: payor?.registered_name ?? "",
      tin: payor?.tin ? `${payor.tin}-${payor.branch_code ?? "000"}` : "",
      address: payor?.registered_address ?? {},
    },
    lines,
    totals: {
      months: [0, 1, 2].map((i) => sum(lines.map((l) => l.months[i]))) as [Decimal, Decimal, Decimal],
      income: sum(lines.flatMap((l) => l.months)),
      withheld: sum(lines.map((l) => l.withheld)),
    },
  };
}

export type IssuedCertificate = NonNullable<Awaited<ReturnType<typeof loadIssuedCertificate>>>;

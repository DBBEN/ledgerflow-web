import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatMoney, toDecimal } from "@/lib/money";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { formatAddress } from "@/features/organizations/schemas";
import { loadPdfData } from "@/features/sales/pdf/data";
import { PrintButton } from "@/features/pos/components/session-forms";

export const metadata: Metadata = { title: "Receipt" };

// A till receipt sized for 80 mm thermal printers. Outside the app shell so only the receipt
// prints. Seller details and wording come from the tax profile and reference data, as on PDFs.
export default async function PosReceiptPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [data, { data: pos }] = await Promise.all([
    loadPdfData(orgId, documentId),
    supabase
      .from("documents")
      .select("pos_tendered::text, pos_change::text, posted_at, pos_sessions!documents_pos_session_fk(pos_registers(name, receipt_footer))")
      .eq("organization_id", orgId)
      .eq("id", documentId)
      .maybeSingle(),
  ]);
  if (!data || data.doc.document_type !== "sales_receipt") notFound();
  const { doc, lines, seller, wording } = data;
  const currency = data.currency;
  const money = (v: string | null | undefined) => formatMoney(v ?? "0", currency);
  const register = pos?.pos_sessions?.pos_registers;
  const buyer = (doc.contact_snapshot ?? {}) as { display_name?: string; tin?: string };
  const postedAt = pos?.posted_at ?? doc.posted_at;
  const when = (postedAt ? new Date(postedAt) : null)?.toLocaleString("en-PH", {
    timeZone: context.organization.timezone,
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main className="mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-snug text-black print:p-0">
      <style>{`@page { size: 80mm auto; margin: 4mm; } body { background: white; }`}</style>
      <div className="text-center">
        <div className="text-sm font-bold">{seller.name}</div>
        {seller.businessStyle ? <div>{seller.businessStyle}</div> : null}
        <div>{formatAddress(seller.address)}</div>
        <div>{wording.header}</div>
        <div className="mt-2 font-bold">{wording.title}</div>
        <div>No. {doc.number}</div>
        <div>{when}</div>
        {register ? <div>{register.name}</div> : null}
      </div>
      {buyer.display_name ? (
        <div className="mt-2">
          Sold to: {buyer.display_name}
          {buyer.tin ? ` · TIN ${buyer.tin}` : ""}
        </div>
      ) : null}
      <div className="my-2 border-t border-dashed border-black" />
      {lines.map((l) => (
        <div key={l.line_no} className="mb-1">
          <div>{l.description ?? l.items?.name}</div>
          <div className="flex justify-between">
            <span>
              {toDecimal(l.quantity ?? "0").toString()} × {money(l.unit_price)}
              {l.discount_rate && toDecimal(l.discount_rate).gt(0) ? ` −${toDecimal(l.discount_rate).times(100).toString()}%` : ""}
            </span>
            <span>{money(l.line_amount)}</span>
          </div>
        </div>
      ))}
      <div className="my-2 border-t border-dashed border-black" />
      {seller.isVat ? (
        <>
          <Row label="VATable sales" value={money(doc.vatable_amount)} />
          <Row label="VAT-exempt sales" value={money(doc.vat_exempt_amount)} />
          <Row label="Zero-rated sales" value={money(doc.zero_rated_amount)} />
          <Row label={`VAT${seller.vatRate ? ` ${toDecimal(seller.vatRate).times(100).toString()}%` : ""}`} value={money(doc.tax_total)} />
        </>
      ) : null}
      <div className="mt-1 flex justify-between text-sm font-bold">
        <span>TOTAL</span>
        <span>{money(doc.total)}</span>
      </div>
      <Row label={doc.payment_method ?? "Paid"} value={money(pos?.pos_tendered ?? doc.total)} />
      {pos?.pos_change && toDecimal(pos.pos_change).gt(0) ? <Row label="Change" value={money(pos.pos_change)} /> : null}
      {doc.reference ? <Row label="Reference" value={doc.reference} /> : null}
      <div className="my-2 border-t border-dashed border-black" />
      {wording.footer ? <div className="text-center whitespace-pre-line">{wording.footer}</div> : null}
      {register?.receipt_footer ? <div className="mt-1 text-center whitespace-pre-line">{register.receipt_footer}</div> : null}
      <div className="mt-4 text-center print:hidden">
        <PrintButton />
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

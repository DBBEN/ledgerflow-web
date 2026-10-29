import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatMoney, toBase, toDecimal } from "@/lib/money";
import { trimRate } from "@/features/currencies/rates";
import { formatAddress } from "@/features/organizations/schemas";
import type { PdfData } from "./data";

// Built-in PDF fonts have no peso sign, so amounts print with the currency code.
const money = (value: string | null | undefined, currency: string) => `${currency} ${formatMoney(value ?? "0", currency, { symbol: false })}`;
const qty = (value: string | null) => (value ? toDecimal(value).toString() : "");

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica", color: "#111" },
  row: { flexDirection: "row" },
  between: { flexDirection: "row", justifyContent: "space-between" },
  seller: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  muted: { color: "#555" },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", textAlign: "right" },
  box: { marginTop: 16, padding: 8, borderWidth: 1, borderColor: "#ddd" },
  label: { fontSize: 7, color: "#666", marginBottom: 2, textTransform: "uppercase" },
  th: { fontFamily: "Helvetica-Bold", paddingVertical: 4, borderBottomWidth: 1, borderColor: "#999" },
  td: { paddingVertical: 4, borderBottomWidth: 0.5, borderColor: "#ddd" },
  totals: { marginTop: 10, marginLeft: "auto", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: { fontFamily: "Helvetica-Bold", fontSize: 11, borderTopWidth: 1, borderColor: "#333", paddingTop: 4, marginTop: 2 },
  footer: { position: "absolute", bottom: 28, left: 36, right: 36, fontSize: 8, color: "#444", textAlign: "center" },
  draft: { position: "absolute", top: 320, left: 60, fontSize: 48, color: "#e5e5e5", transform: "rotate(-30deg)" },
});

function TotalRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={[s.totalRow, strong ? s.grand : {}]}>
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

function DocumentPdf({ data }: { data: PdfData }) {
  const { doc, lines, seller, wording, currency, baseCurrency } = data;
  const buyer = (doc.contact_snapshot ?? {}) as { display_name?: string; company_name?: string; tin?: string; tin_branch_code?: string; address?: unknown };
  const isDraft = doc.status === "draft";
  const nonZero = (v: string | null) => v !== null && !toDecimal(v).isZero();
  const isPo = doc.document_type === "purchase_order";

  return (
    <Document title={`${wording.title} ${doc.number ?? "DRAFT"}`} author={seller.name}>
      <Page size="A4" style={s.page}>
        {isDraft || doc.status === "void" ? <Text style={s.draft}>{isDraft ? "DRAFT — NOT VALID" : "VOID"}</Text> : null}
        <View style={s.between}>
          <View style={{ maxWidth: 300 }}>
            <Text style={s.seller}>{seller.name}</Text>
            {seller.businessStyle ? <Text>{seller.businessStyle}</Text> : null}
            <Text style={s.muted}>{formatAddress(seller.address)}</Text>
            <Text>{wording.header}</Text>
          </View>
          <View>
            <Text style={s.title}>{wording.title}</Text>
            <Text style={{ textAlign: "right", marginTop: 4 }}>No. {doc.number ?? "—"}</Text>
            <Text style={{ textAlign: "right" }}>Date: {doc.document_date}</Text>
            {doc.due_date ? <Text style={{ textAlign: "right" }}>{isPo ? "Deliver by" : "Due"}: {doc.due_date}</Text> : null}
            {doc.expiry_date ? <Text style={{ textAlign: "right" }}>Valid until: {doc.expiry_date}</Text> : null}
            {doc.reference ? <Text style={{ textAlign: "right" }}>Ref: {doc.reference}</Text> : null}
          </View>
        </View>

        <View style={s.box}>
          <Text style={s.label}>{isPo ? "Vendor" : doc.document_type === "credit_note" ? "Credited to" : "Sold to"}</Text>
          <Text style={{ fontFamily: "Helvetica-Bold" }}>
            {buyer.company_name || buyer.display_name || data.contact?.display_name || (doc.document_type === "sales_receipt" ? "Walk-in customer" : "")}
          </Text>
          {buyer.tin ? <Text>TIN: {buyer.tin}{buyer.tin_branch_code ? `-${buyer.tin_branch_code}` : ""}</Text> : null}
          {buyer.address ? <Text style={s.muted}>{formatAddress(buyer.address)}</Text> : null}
        </View>

        <View style={{ marginTop: 16 }}>
          <View style={s.row}>
            <Text style={[s.th, { flex: 1 }]}>Description</Text>
            <Text style={[s.th, { width: 50, textAlign: "right" }]}>Qty</Text>
            <Text style={[s.th, { width: 90, textAlign: "right" }]}>Unit price</Text>
            <Text style={[s.th, { width: 100, textAlign: "right" }]}>Amount</Text>
          </View>
          {lines.map((l) => (
            <View key={l.line_no} style={s.row} wrap={false}>
              <Text style={[s.td, { flex: 1 }]}>
                {l.description ?? l.items?.name}
                {seller.isVat && l.vat_treatment && l.vat_treatment !== "vatable" && l.vat_treatment !== "none"
                  ? ` (${l.vat_treatment === "exempt" ? "VAT-exempt" : "zero-rated"})`
                  : ""}
              </Text>
              <Text style={[s.td, { width: 50, textAlign: "right" }]}>{qty(l.quantity)}</Text>
              <Text style={[s.td, { width: 90, textAlign: "right" }]}>{formatMoney(l.unit_price ?? "0", currency, { symbol: false })}</Text>
              <Text style={[s.td, { width: 100, textAlign: "right" }]}>{formatMoney(l.line_amount ?? "0", currency, { symbol: false })}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals}>
          {isPo ? (
            <>
              <TotalRow label="Subtotal" value={money(doc.subtotal, currency)} />
              {nonZero(doc.tax_total) ? <TotalRow label="VAT" value={money(doc.tax_total, currency)} /> : null}
            </>
          ) : seller.isVat ? (
            <>
              <TotalRow label="VATable Sales" value={money(doc.vatable_amount, currency)} />
              <TotalRow label="VAT-Exempt Sales" value={money(doc.vat_exempt_amount, currency)} />
              <TotalRow label="Zero-Rated Sales" value={money(doc.zero_rated_amount, currency)} />
              <TotalRow label={`VAT Amount${seller.vatRate ? ` (${toDecimal(seller.vatRate).times(100).toString()}%)` : ""}`} value={money(doc.tax_total, currency)} />
            </>
          ) : null}
          {nonZero(doc.discount_total) ? <TotalRow label="Less discount (included)" value={money(doc.discount_total, currency)} /> : null}
          <TotalRow
            label={isPo ? "Total" : doc.document_type === "credit_note" ? "Total Credit" : doc.document_type === "sales_receipt" ? "Total Amount" : "Total Amount Due"}
            value={money(doc.total, currency)}
            strong
          />
          {currency !== baseCurrency ? (
            <TotalRow
              label={`In ${baseCurrency} at ${trimRate(doc.exchange_rate)}`}
              value={money(toBase(doc.total, doc.exchange_rate).toFixed(2), baseCurrency)}
            />
          ) : null}
          {doc.document_type === "sales_receipt" && doc.status === "paid" ? (
            <Text style={{ textAlign: "right", marginTop: 4, fontFamily: "Helvetica-Bold" }}>
              PAID{doc.payment_method ? ` · ${doc.payment_method}` : ""}
            </Text>
          ) : null}
          {nonZero(doc.withholding_total) && doc.document_type === "invoice" ? (
            <>
              <TotalRow label="Less: Withholding tax (2307)" value={money(doc.withholding_total, currency)} />
              <TotalRow label="Net amount payable" value={money(toDecimal(doc.total).minus(toDecimal(doc.withholding_total)).toFixed(2), currency)} />
            </>
          ) : null}
        </View>

        {doc.notes ? (
          <View style={{ marginTop: 16 }}>
            <Text style={s.label}>Notes</Text>
            <Text>{doc.notes}</Text>
          </View>
        ) : null}
        {doc.terms_text ? (
          <View style={{ marginTop: 8 }}>
            <Text style={s.label}>Terms</Text>
            <Text>{doc.terms_text}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          {wording.footer ? <Text style={{ fontFamily: "Helvetica-Bold" }}>{wording.footer}</Text> : null}
          {seller.casPermitNo ? <Text>Acknowledgement / permit no. {seller.casPermitNo}</Text> : null}
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderDocumentPdf(data: PdfData): Promise<Buffer> {
  return renderToBuffer(<DocumentPdf data={data} />);
}

export function pdfFilename(data: PdfData) {
  return `${(data.doc.number ?? `draft-${data.doc.document_type}`).replace(/[^A-Za-z0-9-]/g, "_")}.pdf`;
}

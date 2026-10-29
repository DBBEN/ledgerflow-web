import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatMoney, type Decimal } from "@/lib/money";
import { formatAddress } from "@/features/organizations/schemas";
import { quarterLabel, type IssuedCertificate } from "./certificate";

const amount = (value: Decimal) => formatMoney(value, "PHP", { symbol: false });

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica", color: "#111" },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textAlign: "center" },
  subtitle: { textAlign: "center", color: "#555", marginTop: 2 },
  section: { marginTop: 14, padding: 8, borderWidth: 1, borderColor: "#ccc" },
  label: { fontSize: 7, color: "#666", marginBottom: 2, textTransform: "uppercase" },
  bold: { fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row" },
  th: { fontFamily: "Helvetica-Bold", paddingVertical: 4, borderBottomWidth: 1, borderColor: "#999", fontSize: 8 },
  td: { paddingVertical: 4, borderBottomWidth: 0.5, borderColor: "#ddd" },
  total: { fontFamily: "Helvetica-Bold", paddingVertical: 4, borderTopWidth: 1, borderColor: "#333" },
  note: { marginTop: 18, fontSize: 7.5, color: "#555" },
  sign: { marginTop: 36, flexDirection: "row", justifyContent: "space-between" },
  line: { borderTopWidth: 0.75, borderColor: "#333", width: 220, paddingTop: 3, textAlign: "center", fontSize: 8 },
});

const COLS = [{ flex: 1 }, { width: 50 }, { width: 70, textAlign: "right" as const }, { width: 70, textAlign: "right" as const }, { width: 70, textAlign: "right" as const }, { width: 75, textAlign: "right" as const }, { width: 70, textAlign: "right" as const }];

function CertificatePdf({ c }: { c: IssuedCertificate }) {
  const months = [0, 1, 2].map((i) => {
    const d = new Date(`${c.periodFrom}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + i);
    return d.toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
  });
  return (
    <Document title={`2307 ${c.payee.name} ${quarterLabel(c.periodFrom)}`} author={c.payor.name}>
      <Page size="A4" orientation="landscape" style={s.page}>
        <Text style={s.title}>Certificate of Creditable Tax Withheld at Source</Text>
        <Text style={s.subtitle}>
          Data for BIR Form 2307 · For the period {c.periodFrom} to {c.periodTo} ({quarterLabel(c.periodFrom)})
        </Text>

        <View style={[s.row, { gap: 12 }]}>
          <View style={[s.section, { flex: 1 }]}>
            <Text style={s.label}>Part I — Payee</Text>
            <Text style={s.bold}>{c.payee.name}</Text>
            <Text>TIN: {c.payee.tin || "—"}</Text>
            <Text>{formatAddress(c.payee.address)}</Text>
          </View>
          <View style={[s.section, { flex: 1 }]}>
            <Text style={s.label}>Part II — Payor</Text>
            <Text style={s.bold}>{c.payor.name}</Text>
            <Text>TIN: {c.payor.tin || "—"}</Text>
            <Text>{formatAddress(c.payor.address)}</Text>
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.label}>Part III — Details of monthly income payments and taxes withheld</Text>
          <View style={s.row}>
            <Text style={[s.th, COLS[0]]}>Income payments subject to expanded withholding tax</Text>
            <Text style={[s.th, COLS[1]]}>ATC</Text>
            <Text style={[s.th, COLS[2]]}>1st month ({months[0]})</Text>
            <Text style={[s.th, COLS[3]]}>2nd month ({months[1]})</Text>
            <Text style={[s.th, COLS[4]]}>3rd month ({months[2]})</Text>
            <Text style={[s.th, COLS[5]]}>Total</Text>
            <Text style={[s.th, COLS[6]]}>Tax withheld</Text>
          </View>
          {c.lines.map((l) => (
            <View key={l.atc} style={s.row} wrap={false}>
              <Text style={[s.td, COLS[0]]}>{l.description}</Text>
              <Text style={[s.td, COLS[1]]}>{l.atc}</Text>
              <Text style={[s.td, COLS[2]]}>{amount(l.months[0])}</Text>
              <Text style={[s.td, COLS[3]]}>{amount(l.months[1])}</Text>
              <Text style={[s.td, COLS[4]]}>{amount(l.months[2])}</Text>
              <Text style={[s.td, COLS[5]]}>{amount(l.months[0].plus(l.months[1]).plus(l.months[2]))}</Text>
              <Text style={[s.td, COLS[6]]}>{amount(l.withheld)}</Text>
            </View>
          ))}
          <View style={s.row}>
            <Text style={[s.total, COLS[0]]}>Total</Text>
            <Text style={[s.total, COLS[1]]} />
            <Text style={[s.total, COLS[2]]}>{amount(c.totals.months[0])}</Text>
            <Text style={[s.total, COLS[3]]}>{amount(c.totals.months[1])}</Text>
            <Text style={[s.total, COLS[4]]}>{amount(c.totals.months[2])}</Text>
            <Text style={[s.total, COLS[5]]}>{amount(c.totals.income)}</Text>
            <Text style={[s.total, COLS[6]]}>{amount(c.totals.withheld)}</Text>
          </View>
        </View>

        <View style={s.sign}>
          <Text style={s.line}>Payor / authorized representative</Text>
          <Text style={s.line}>Payee / authorized representative</Text>
        </View>
        <Text style={s.note}>
          Amounts in PHP. Prepared from the payor&apos;s books for completing the official BIR Form 2307; confirm with your accountant whether this
          layout may be given to the payee as is.{c.certificateNo ? ` Reference no. ${c.certificateNo}.` : ""}
        </Text>
      </Page>
    </Document>
  );
}

export async function renderCertificatePdf(c: IssuedCertificate): Promise<Buffer> {
  return renderToBuffer(<CertificatePdf c={c} />);
}

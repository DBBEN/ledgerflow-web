import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { toCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/money";
import { firstCellSpan, type ReportModel } from "./model";

// CSV: one line per row with raw decimal amounts; nesting shown by indenting the first column.
export function reportCsv(model: ReportModel) {
  const keys = model.columns.map((c) => c.key);
  const rows = model.rows.map((r) => {
    const out: Record<string, unknown> = {};
    model.columns.forEach((c, i) => {
      const value = r.cells[c.key] ?? "";
      out[c.key] = i === 0 && r.depth ? `${"  ".repeat(r.depth)}${value}` : value;
    });
    return out;
  });
  const header = Object.fromEntries(model.columns.map((c) => [c.key, c.label]));
  return toCsv(keys, [header, ...rows]).split("\r\n").slice(1).join("\r\n");
}

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 8, fontFamily: "Helvetica", color: "#111" },
  org: { fontSize: 9, color: "#555" },
  title: { fontSize: 14, fontFamily: "Helvetica-Bold", marginTop: 2 },
  subtitle: { color: "#555", marginTop: 2, marginBottom: 12 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e5e5e5", paddingVertical: 3 },
  head: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#999", paddingVertical: 3, fontFamily: "Helvetica-Bold" },
  section: { fontFamily: "Helvetica-Bold", backgroundColor: "#f4f4f5" },
  subtotal: { fontFamily: "Helvetica-Bold" },
  total: { fontFamily: "Helvetica-Bold", borderTopWidth: 1, borderColor: "#333" },
  note: { marginTop: 10, fontSize: 7, color: "#555" },
  footer: { position: "absolute", bottom: 16, left: 32, right: 32, fontSize: 7, color: "#888", flexDirection: "row", justifyContent: "space-between" },
});

function ReportPdf({ model, organization, generatedAt }: { model: ReportModel; organization: string; generatedAt: string }) {
  const wide = model.columns.length > 5;
  const first = model.columns.length > 6 ? 2.2 : 3;
  const cell = (key: string, i: number, value: string | null | undefined, kind: string, span = 1) => {
    const text = value === null || value === undefined ? "" : kind === "money" ? formatMoney(value, model.currency, { symbol: false }) : kind === "percent" ? `${value}%` : value;
    return (
      <Text key={key} style={{ flex: (i === 0 ? first : 1) + (span - 1), textAlign: kind === "text" ? "left" : "right", paddingRight: 4 }}>
        {text}
      </Text>
    );
  };
  return (
    <Document title={`${model.title} — ${organization}`} author={organization}>
      <Page size="A4" orientation={wide ? "landscape" : "portrait"} style={s.page}>
        <Text style={s.org}>{organization}</Text>
        <Text style={s.title}>{model.title}</Text>
        <Text style={s.subtitle}>
          {model.subtitle} · Amounts in {model.currency}
        </Text>
        <View style={s.head} fixed>
          {model.columns.map((c, i) => cell(c.key, i, c.label, c.kind === "text" ? "text" : "head"))}
        </View>
        {model.rows.length === 0 ? <Text style={{ marginTop: 8 }}>{model.empty ?? "Nothing to show."}</Text> : null}
        {model.rows.map((r, n) => (
          <View key={n} style={[s.row, r.type && r.type !== "row" ? s[r.type] : {}, { paddingLeft: (r.depth ?? 0) * 10 }]} wrap={false}>
            {model.columns.map((c, i) => {
              const span = firstCellSpan(r, model.columns);
              return i > 0 && i < span ? null : cell(c.key, i, r.cells[c.key], c.kind, i === 0 ? span : 1);
            })}
          </View>
        ))}
        {model.notes?.map((note) => (
          <Text key={note} style={s.note}>
            {note}
          </Text>
        ))}
        <View style={s.footer} fixed>
          <Text>Generated {generatedAt} · LedgerFlow</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function reportPdf(model: ReportModel, organization: string, generatedAt: string): Promise<Buffer> {
  return renderToBuffer(<ReportPdf model={model} organization={organization} generatedAt={generatedAt} />);
}

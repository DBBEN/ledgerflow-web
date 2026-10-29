import { formatMoney } from "@/lib/money";

// Default subject and message for emailing a document: prefilled in the Send dialog and used
// as-is when the scheduled job sends a recurring invoice.
export function documentEmailDefaults(d: {
  label: string;
  number: string | null;
  contactName: string;
  total: string;
  dueDate: string | null;
  currency: string;
  sellerName: string;
}) {
  return {
    subject: `${d.label} ${d.number ?? ""} from ${d.sellerName}`.replace(/\s+/g, " "),
    message: `Hi ${d.contactName},\n\nPlease find attached ${d.label.toLowerCase()} ${d.number ?? ""} for ${formatMoney(d.total, d.currency)}${d.dueDate ? `, due ${d.dueDate}` : ""}.\n\nThank you,\n${d.sellerName}`,
  };
}

// The HTML body of a document email: the message as paragraphs and a small footer.
export function documentEmailHtml(message: string, sellerName: string, escape: (v: string) => string) {
  const paragraphs = message.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");
  return `${paragraphs}<p style="color:#666;font-size:12px">${escape(sellerName)} · sent with LedgerFlow</p>`;
}

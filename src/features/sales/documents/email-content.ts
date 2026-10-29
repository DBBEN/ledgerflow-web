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

// A payment reminder for an unpaid invoice: before its due date, on it, or after it.
export function reminderEmailDefaults(d: {
  number: string | null;
  contactName: string;
  balance: string;
  dueDate: string;
  today: string;
  currency: string;
  sellerName: string;
}) {
  const days = Math.round((Date.parse(`${d.today}T00:00:00Z`) - Date.parse(`${d.dueDate}T00:00:00Z`)) / 86_400_000);
  const amount = formatMoney(d.balance, d.currency);
  const number = d.number ?? "";
  const when =
    days < 0 ? `is due on ${d.dueDate}` : days === 0 ? "is due today" : `was due on ${d.dueDate} (${days} day${days === 1 ? "" : "s"} ago)`;
  return {
    subject: `${days > 0 ? "Overdue" : "Reminder"}: invoice ${number} from ${d.sellerName}`.replace(/\s+/g, " "),
    message: `Hi ${d.contactName},\n\nThis is a friendly reminder that invoice ${number} ${when}. The balance of ${amount} is still open; the invoice is attached.\n\nIf you have already paid, thank you, and please ignore this message.\n\n${d.sellerName}`,
  };
}

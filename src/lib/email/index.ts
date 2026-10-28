import "server-only";

// Pluggable email delivery. Provider chosen by EMAIL_PROVIDER, or automatically:
// RESEND_API_KEY → Resend; MAILPIT_URL → local Mailpit (Supabase's dev inbox); else log only.

export type EmailAttachment = { filename: string; content: Buffer; contentType: string };
export type EmailMessage = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
};
export type EmailProvider = "resend" | "mailpit" | "log";
export type SendResult = { provider: EmailProvider; status: "sent" | "logged" | "failed"; id?: string; error?: string };

export function emailProvider(): EmailProvider {
  const configured = process.env.EMAIL_PROVIDER as EmailProvider | undefined;
  if (configured === "resend" || configured === "mailpit" || configured === "log") return configured;
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.MAILPIT_URL) return "mailpit";
  return "log";
}

function sender() {
  const from = process.env.EMAIL_FROM ?? "LedgerFlow <no-reply@ledgerflow.test>";
  const match = from.match(/^\s*(.*?)\s*<(.+)>\s*$/);
  return { raw: from, name: match?.[1] || "LedgerFlow", email: match?.[2] ?? from };
}

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const provider = emailProvider();
  try {
    if (provider === "resend") return await sendWithResend(message);
    if (provider === "mailpit") return await sendWithMailpit(message);
    console.info(`[email:log] to=${message.to.join(",")} subject="${message.subject}" attachments=${message.attachments?.length ?? 0}`);
    return { provider, status: "logged" };
  } catch (error) {
    return { provider, status: "failed", error: error instanceof Error ? error.message : String(error) };
  }
}

async function sendWithResend(message: EmailMessage): Promise<SendResult> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: sender().raw,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      reply_to: message.replyTo,
      attachments: message.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
    }),
  });
  const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) return { provider: "resend", status: "failed", error: body.message ?? `HTTP ${response.status}` };
  return { provider: "resend", status: "sent", id: body.id };
}

async function sendWithMailpit(message: EmailMessage): Promise<SendResult> {
  const from = sender();
  const response = await fetch(`${process.env.MAILPIT_URL}/api/v1/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: from.email, Name: from.name },
      To: message.to.map((email) => ({ Email: email })),
      ReplyTo: message.replyTo ? [{ Email: message.replyTo }] : undefined,
      Subject: message.subject,
      HTML: message.html,
      Text: message.text,
      Attachments: message.attachments?.map((a) => ({ Content: a.content.toString("base64"), Filename: a.filename, ContentType: a.contentType })),
    }),
  });
  const body = (await response.json().catch(() => ({}))) as { ID?: string };
  if (!response.ok) return { provider: "mailpit", status: "failed", error: `HTTP ${response.status}` };
  return { provider: "mailpit", status: "sent", id: body.ID };
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

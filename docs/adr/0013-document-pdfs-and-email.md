# 0013. Document PDFs and email delivery

- Status: Accepted
- Date: 2026-10-29

## Context
Quotes, invoices and credit notes must print with the BIR-relevant wording for the seller's
registration on the document date, and be emailed to customers. Email providers differ between
production and local development, and development must not send real mail.

## Decision
- PDFs are rendered on the server with `@react-pdf/renderer` (`src/features/sales/pdf`), from
  `GET /api/documents/[id]/pdf` (RLS decides access) and for email attachments. Wording comes from
  `document_wording_templates` for the tax profile in effect on the document date, overridable per
  profile (ADR-0011). The built-in PDF fonts have no peso sign, so amounts print as `PHP 1,234.00`.
- Email goes through `src/lib/email` with three providers chosen by environment: Resend
  (`RESEND_API_KEY`) in production, Mailpit (`MAILPIT_URL`, the inbox the Supabase CLI runs at
  `127.0.0.1:54324`) in development and E2E tests, and a log-only fallback.
- Every attempt is stored in `email_messages` (status `sent`, `failed` or `logged`). Sending marks
  the document sent; for quotes this assigns the number first, so the PDF shows it.
- Invitation emails use the same provider; the invitation link is also shown in the UI, so a missing
  provider never blocks inviting someone.

## Consequences
- Local development and Playwright can verify real delivery and attachments through Mailpit's API.
- Swapping providers is an environment change. A queue (retries, bounces) can be added behind the
  same interface later.

## Alternatives considered
- Headless-browser HTML-to-PDF: heavier runtime, slower cold starts on serverless.
- Supabase Edge Function for email: an extra deployment unit with no benefit at this stage.

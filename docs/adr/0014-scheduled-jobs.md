# 0014. Scheduled jobs: one cron route, work in Postgres, an email outbox

- Status: Accepted
- Date: 2026-10-29

## Context
Phase 6 adds work that happens without anyone pressing a button: recurring invoices, bills and
expenses are created on their dates (some posted and emailed), and payment reminders go out. The
plan in §2 said "Edge Functions + pg_cron". The documents themselves are pure database work, but
emailing them needs the PDF renderer and email providers, which live in the Next.js app
(ADR-0013). Recreating those in Deno would mean two copies of the PDF templates and wording code.

## Decision
- **One scheduled entry point:** `GET /api/cron`, called daily by Vercel Cron (`vercel.json`,
  22:00 UTC = 06:00 in Manila) with `Authorization: Bearer $CRON_SECRET`. Without the secret set
  the route is closed. Any other scheduler (pg_cron with pg_net, a system cron) can call it the same
  way. The route uses the service role through `src/lib/supabase/admin.ts`, the only module that
  reads `SUPABASE_SERVICE_ROLE_KEY` (server-only), and calls only RPCs granted to `service_role`.
- **The work stays in Postgres, one RPC per step.** `run_due_recurring_schedules()` creates what
  every organization's schedules owe up to today in the organization's timezone. Each schedule runs
  in its own subtransaction; a failure pauses that schedule with the error and the rest carry on.
- **Runs act as a member.** A schedule stores `run_as`, the member who last saved or resumed it.
  A run sets the request claims to that member, so the same save RPCs as the screens run with that
  member's permissions, audit trail and `created_by`. A member who loses the permission makes the
  schedule pause with "Missing permission"; whoever resumes it takes it over.
- **Email outbox.** Mail that leaves without a person pressing Send is queued in `email_outbox` by
  the database. The job claims a batch (`claim_outbox_emails`, `skip locked`, retried after 15
  minutes up to 3 attempts), renders and sends each email with the same code as the Send dialog,
  and records the result with `complete_outbox_email`, which writes `email_messages` and marks the
  document sent, exactly like a manual send.
- Members can also "Run what's due" for their organization (`run_recurring_schedules`), which
  creates documents at once; queued emails go out with the next job.

## Consequences
- No Deno code, one deployment unit; PDF and email code have one home.
- Repeating a run is harmless: schedules advance as they create documents, and outbox rows are
  claimed before sending.
- The service role key is now needed in production for scheduled work (still never in the browser
  or in actions that act for a user).
- Daily granularity: a document due today is created by the morning run (or "Run what's due").

## Alternatives considered
- pg_cron calling SQL directly for documents plus an Edge Function for email: two schedulers and a
  second copy of the PDF code.
- Generating in the browser on login: depends on someone opening the app; no emails.

# Local setup on a new computer

Step-by-step guide for getting LedgerFlow running on a fresh machine (written for Windows +
PowerShell; the commands are the same on macOS/Linux except where noted). The short version is in
the [README](../README.md#getting-started).

## 1. Prerequisites

| Tool | Version | Check |
| --- | --- | --- |
| Node.js | 22.x | `node --version` |
| Playwright Chromium (for `npm run test:e2e`) | `npx playwright install chromium` | — |
| Git | any recent | `git --version` |
| Docker Desktop | any recent, **running** | `docker info` |

Docker Desktop on Windows:

- Use the **WSL 2 backend** (Settings → General).
- Give Docker at least **4 GB of memory** (Settings → Resources); the Supabase stack runs about a
  dozen containers.
- Start Docker Desktop and wait until it says "Engine running" before step 3.

The Supabase CLI is a dev dependency of the project, so there is nothing to install globally; every
command below uses `npx supabase …`.

## 2. Clone and install

```bash
git clone <repo-url> ledgerflow-web
cd ledgerflow-web
npm install
```

## 3. Start the local Supabase stack

```bash
npx supabase start
```

The first run downloads the Docker images (several minutes). It then applies every migration in
`supabase/migrations/` and runs `supabase/seed.sql`. When it finishes it prints the URLs and keys;
print them again any time with `npx supabase status`.

Local services (ports from `supabase/config.toml`):

| Service | URL |
| --- | --- |
| API | http://127.0.0.1:54321 |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Studio (DB browser) | http://127.0.0.1:54323 |
| Mailpit (local inbox) | http://127.0.0.1:54324 |

## 4. Create `.env.local`

```powershell
Copy-Item .env.example .env.local   # macOS/Linux: cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` with the publishable key from `npx supabase status`
(older CLI versions call it the "anon key"). The other defaults already point at the local stack.
`.env.local` is git-ignored, so it never travels with the repo; recreate it on every machine.

## 5. Generate types and verify

```bash
npm run db:types        # regenerates src/lib/db.types.ts from the local DB
npx supabase test db    # pgTAP tests
npm run typecheck
npm run test
```

`git status` should stay clean after `db:types`; if `src/lib/db.types.ts` changes, the committed
types were out of date with the migrations.

## 6. Run the app

```bash
npm run dev
```

Open http://localhost:3000 and sign in with one of the demo users listed at the top of
[`supabase/seed.sql`](../supabase/seed.sql) (one per role, sharing a local-only password). Emails
(magic links, invoices, invitations) land in Mailpit at http://127.0.0.1:54324.

## Scheduled jobs (recurring documents, reminders)

The daily job is `GET /api/cron` ([ADR-0014](adr/0014-scheduled-jobs.md)). To run it locally, add
two lines to `.env.local`: `SUPABASE_SERVICE_ROLE_KEY` (the `SERVICE_ROLE_KEY` printed by
`npx supabase status`) and any `CRON_SECRET`. Then:

```bash
curl -H "Authorization: Bearer <your CRON_SECRET>" http://localhost:3000/api/cron
```

Emails it sends land in Mailpit. In the app, *Run what's due* on the recurring pages creates due
documents without the job (their emails wait for the next job run).

## Customer portal and online payments

The seed gives Sari-Sari Hub (Bayani Trading) a portal link:
http://localhost:3000/portal/demo-sari-sari-hub-portal. In development, *Pay* uses the built-in
test gateway (no real money). The portal pages need `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`,
like the scheduled job. To try PayMongo, add its test keys (`PAYMONGO_SECRET_KEY`,
`PAYMONGO_WEBHOOK_SECRET`; see `.env.example`) and choose it under Settings › Online payments; its
webhook must reach `/api/payments/paymongo/webhook` (use a tunnel such as ngrok locally).

## Day-to-day

| Task | Command |
| --- | --- |
| Stop the stack (keeps data) | `npx supabase stop` |
| Start it again | `npx supabase start` |
| Re-apply migrations + seed on an empty DB | `npx supabase db reset` |
| Wipe everything, including data volumes | `npx supabase stop --no-backup`, then `npx supabase start` |
| After pulling new code (apply new migrations, keep your data) | `npx supabase migration up --local` |
| See which migrations the local DB is missing | `npx supabase migration list --local` |
| After changing a migration | `npx supabase db reset`, `npm run db:test`, `npm run db:types` |

## Without Docker

If Docker isn't available, the database side can still be checked in-process with PGlite:

```bash
npm run db:test:pglite    # migrations + pgTAP tests
npm run db:types:pglite   # same-shape types
```

The app itself needs a real Supabase instance (auth and the REST API), so running it locally still
requires Docker.

## Troubleshooting

- **`docker` errors / "Cannot connect to the Docker daemon"**: Docker Desktop isn't running yet.
  Start it and wait for "Engine running".
- **Port already in use (54321–54324)**: another Supabase project is running. List containers with
  `docker ps`, stop the other project with `npx supabase stop --project-id <id>`, or change the
  ports in `supabase/config.toml`.
- **Containers keep restarting or `supabase start` times out**: raise Docker's memory limit, then
  `npx supabase stop --no-backup` and start again.
- **Seed or migration error on start**: run `npx supabase db reset` to see the full error; the
  migration that failed is named in the output.
- **404 right after saving a document, or "column … does not exist"**: the code is newer than
  the local database. Run `npx supabase migration list --local`; apply the missing ones with
  `npx supabase migration up --local` (keeps data) or `npx supabase db reset` (fresh seed).
- **Login fails with "Invalid API key"**: the key in `.env.local` is from a different machine or
  stack. Copy it again from `npx supabase status` and restart `npm run dev`.

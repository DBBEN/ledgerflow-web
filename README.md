# LedgerFlow

Multi-tenant, double-entry accounting for Philippine small and medium businesses (working name).
Next.js 16 + Supabase. Architecture, decisions and roadmap are in [`docs/`](docs/ARCHITECTURE.md).

## Getting started

Prerequisites: Node 22, [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local
Supabase stack).

```bash
npm install
npx supabase start          # prints the API URL and publishable key
cp .env.example .env.local  # paste the URL and publishable key
npx supabase db reset       # migrations + seed (two demo organizations)
npm run dev                 # http://localhost:3000
```

Setting up on a new computer, resetting the stack or troubleshooting Docker: see
[`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md).

Demo users and the local-only password are listed at the top of [`supabase/seed.sql`](supabase/seed.sql).
Local auth emails (magic links, password resets) and app emails (invoices, quotes, invitations, with
`MAILPIT_URL` set) are caught by the local inbox at http://127.0.0.1:54324. Production uses Resend
(`RESEND_API_KEY`).

## Checks

```bash
npm run typecheck
npm run lint
npm run test                # Vitest
npm run db:test             # pgTAP via Supabase (Docker)
npm run db:test:pglite      # the same pgTAP files on in-process Postgres, no Docker
npm run test:e2e            # Playwright (main flow needs the local stack and seed)
```

See [`CLAUDE.md`](CLAUDE.md) for conventions.

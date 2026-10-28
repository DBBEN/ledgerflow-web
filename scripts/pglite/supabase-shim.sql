-- Minimal stand-in for what a Supabase database provides before our migrations run, so the
-- migrations and pgTAP tests can run in PGlite (in-process Postgres) without Docker.
-- Only used by scripts/pglite/run-db-tests.mjs; never applied to a real database.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension btree_gist with schema extensions;
create extension pg_trgm with schema extensions;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create extension pgcrypto with schema extensions;

-- The columns of GoTrue's tables that seed.sql writes.
create table auth.users (
  instance_id uuid,
  id uuid primary key,
  aud text,
  role text,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_app_meta_data jsonb default '{}',
  raw_user_meta_data jsonb default '{}',
  confirmation_token text,
  recovery_token text,
  email_change text,
  email_change_token_new text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table auth.identities (
  id uuid primary key,
  user_id uuid references auth.users (id) on delete cascade,
  provider_id text,
  identity_data jsonb,
  provider text,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
);

-- Same resolution order as Supabase's auth.uid().
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

-- Supabase's default privileges on the public schema: every role can use every object, and
-- RLS is what protects the data. Our migrations tighten this for anon.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

alter database template1 set search_path = "$user", public, extensions;
set search_path = "$user", public, extensions;

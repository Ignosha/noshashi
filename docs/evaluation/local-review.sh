#!/usr/bin/env bash
# Disposable single-user Linux sandbox only. Run from repository root.
set -eu
if [[ "${1:-}" != --clean ]]; then
  exec env -i PATH="$PATH" HOME="$HOME" bash "$0" --clean
fi
umask 077
bin=$PWD/node_modules/@embedded-postgres/linux-x64/native/bin
if [[ ! -x "$bin/initdb" ]]; then bin=$(pg_config --bindir); fi
data=$(mktemp -d)
"$bin/initdb" -D "$data" -U agent -A trust --no-locale >/dev/null
"$bin/pg_ctl" -D "$data" -l "$data/log" -o "-h 127.0.0.1 -k '' -p 56439" start
trap '"$bin/pg_ctl" -D "$data" stop; rm -rf "$data"' EXIT
export PGHOST=127.0.0.1 PGPORT=56439 PGUSER=agent PGDATABASE=postgres
node --input-type=module <<'JS'
import pg from 'pg';import fs from 'node:fs'
const c=new pg.Client();await c.connect();await c.query(fs.readFileSync('docs/evaluation/pilot-claims.sql','utf8'));await c.query("CREATE ROLE pilot_a LOGIN");await c.end()
JS
node --input-type=module <<'JS'
import pg from 'pg';const c=new pg.Client();await c.connect();await c.query("create schema auth; create role authenticated; create role anon; create role postgres; create role service_role");await c.end()
JS
export GOTRUE_JWT_SECRET=$(openssl rand -hex 32) GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=59998 GOTRUE_SITE_URL=http://127.0.0.1:59998 API_EXTERNAL_URL=http://127.0.0.1:59998 GOTRUE_DB_DRIVER=postgres GOTRUE_DB_DATABASE_URL='postgres://agent@127.0.0.1:56439/postgres?sslmode=disable&search_path=auth' GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_MFA_TOTP_ENROLL_ENABLED=true GOTRUE_MFA_TOTP_VERIFY_ENABLED=true GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
(cd scratch; exec ./auth) >"$data/auth.log" 2>&1 &
pid=$!
trap 'kill $pid ${rest:-} 2>/dev/null || true; "$bin/pg_ctl" -D "$data" stop; rm -rf "$data"' EXIT
ready() {
  for i in {1..100}; do
    kill -0 "$1" || return 1
    if curl --max-time 1 -sf "$2" >/dev/null; then return 0; fi
    sleep .1
  done
  return 1
}
ready "$pid" http://127.0.0.1:59998/health || { echo 'Scratch Auth unavailable'; exit 1; }
kill -0 "$pid"
node --input-type=module <<'JS'
import pg from 'pg';const c=new pg.Client();await c.connect();await c.query(`
create schema noshashi;
create table noshashi.policy_exceptions(id uuid primary key, organization_id uuid, requested_by uuid, case_id text, receipt_digest text, subject text, evidence jsonb);
alter table noshashi.policy_exceptions enable row level security;
grant usage on schema noshashi,auth to authenticated;
grant select on noshashi.policy_exceptions to authenticated;
create type noshashi.member_role as enum ('owner','admin','analyst','compliance','risk','viewer','api');
create table noshashi.organization_members(organization_id uuid, account_id uuid, role noshashi.member_role, primary key(organization_id,account_id));
alter table noshashi.organization_members enable row level security;
create function noshashi.is_org_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from noshashi.organization_members m
    where m.organization_id=org and m.account_id=(select auth.uid()));
$$;
create function noshashi.has_org_role(org uuid, roles noshashi.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from noshashi.organization_members m
    where m.organization_id=org and m.account_id=(select auth.uid()) and m.role=any(roles));
$$;
create policy policy_exceptions_select_member on noshashi.policy_exceptions for select to authenticated using (noshashi.is_org_member(organization_id));
`);
import fs from 'node:fs';
await c.query(fs.readFileSync('docs/evaluation/pilot-reader.sql','utf8'));
await c.query(fs.readFileSync('docs/evaluation/pilot-reviewed-write.sql','utf8'));
await c.query('grant pilot_review_host to pilot_a');
await c.end()
JS
PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=59997 PGRST_DB_URI='postgres://agent@127.0.0.1:56439/postgres?sslmode=disable' PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$GOTRUE_JWT_SECRET" scratch/postgrest >"$data/rest.log" 2>&1 &
rest=$!
unset GOTRUE_JWT_SECRET
ready "$rest" http://127.0.0.1:59997/ || { echo 'Scratch PostgREST unavailable'; exit 1; }
kill -0 "$rest" "$pid"
if ! NOSHASHI_LOCAL_MFA=1 node --test --test-reporter=tap --test-name-pattern='case review binds' scripts/pilot-delivery.test.mjs >"$data/test.tap" 2>&1; then
  # Print locations only. Auth failures may include session data.
  grep -oE 'pilot-delivery[.]test[.]mjs:[0-9]+:[0-9]+' "$data/test.tap" || true
  exit 1
fi
grep -qx '# pass 1' "$data/test.tap"
grep -Fx '# MFA reviewed payment checks passed' "$data/test.tap"

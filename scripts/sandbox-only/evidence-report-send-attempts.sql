-- STAGING-ONLY SQL TEMPLATE. Never apply through normal migrations.
-- Confirm dashboard project ref xldnawlgjmevmlbcffna and no production data,
-- inspect current schema and RLS, then obtain separate owner approval.
-- Do not apply while staging catalog/SQL checks are failing.
begin;
create table noshashi.sandbox_evidence_report_sends (
  delivery_id text primary key check (delivery_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  idempotency_key text not null unique,
  request_body text check (request_body is null or octet_length(request_body) <= 8000000),
  request_sha256 text not null check (request_sha256 ~ '^[0-9a-f]{64}
  first_attempt_at timestamptz not null,
  generated_at timestamptz not null,
  report_sha256 text not null check (report_sha256 ~ '^[0-9A-F]{64}$'),
  ledger_indexes jsonb not null,
  state text not null check (state in ('pending','accepted','needs_attention')),
  provider_id text,
  check (idempotency_key = 'noshashi-sandbox-report/v1/' || lower(delivery_id)),
  check (
    (state='pending' and request_body is not null and provider_id is null) or
    (state='accepted' and request_body is null and provider_id is not null) or
    (state='needs_attention' and request_body is null and provider_id is null)
  )
);
alter table noshashi.sandbox_evidence_report_sends enable row level security;
revoke all on noshashi.sandbox_evidence_report_sends from public, anon, authenticated;
grant select, insert, update on noshashi.sandbox_evidence_report_sends to service_role;
commit;
-- Operator retention procedure: reconcile provider logs and mark unresolved
-- pending attempts as needs_attention (clear request_body) when the 23h
-- retry boundary closes. Preserve ID, digest, timestamp and status.
),
  provider_context_sha256 text not null check (provider_context_sha256 ~ '^[0-9a-f]{64}
  first_attempt_at timestamptz not null,
  generated_at timestamptz not null,
  report_sha256 text not null check (report_sha256 ~ '^[0-9A-F]{64}$'),
  ledger_indexes jsonb not null,
  state text not null check (state in ('pending','accepted','needs_attention')),
  provider_id text,
  check (idempotency_key = 'noshashi-sandbox-report/v1/' || lower(delivery_id)),
  check (
    (state='pending' and request_body is not null and provider_id is null) or
    (state='accepted' and request_body is null and provider_id is not null) or
    (state='needs_attention' and request_body is null and provider_id is null)
  )
);
alter table noshashi.sandbox_evidence_report_sends enable row level security;
revoke all on noshashi.sandbox_evidence_report_sends from public, anon, authenticated;
grant select, insert, update on noshashi.sandbox_evidence_report_sends to service_role;
commit;
-- Operator retention procedure: reconcile provider logs and mark unresolved
-- pending attempts as needs_attention (clear request_body) when the 23h
-- retry boundary closes. Preserve ID, digest, timestamp and status.
),
  first_attempt_at timestamptz not null,
  generated_at timestamptz not null,
  report_sha256 text not null check (report_sha256 ~ '^[0-9A-F]{64}$'),
  ledger_indexes jsonb not null,
  state text not null check (state in ('pending','accepted','needs_attention')),
  provider_id text,
  check (idempotency_key = 'noshashi-sandbox-report/v1/' || lower(delivery_id)),
  check (
    (state='pending' and request_body is not null and provider_id is null) or
    (state='accepted' and request_body is null and provider_id is not null) or
    (state='needs_attention' and request_body is null and provider_id is null)
  )
);
alter table noshashi.sandbox_evidence_report_sends enable row level security;
revoke all on noshashi.sandbox_evidence_report_sends from public, anon, authenticated;
grant select, insert, update on noshashi.sandbox_evidence_report_sends to service_role;
commit;
-- Operator retention procedure: reconcile provider logs and mark unresolved
-- pending attempts as needs_attention (clear request_body) when the 23h
-- retry boundary closes. Preserve ID, digest, timestamp and status.

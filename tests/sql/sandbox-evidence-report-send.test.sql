-- Execute the EXACT manual staging-only SQL file through the existing
-- throwaway Postgres test harness. Never point this test at a real project.
-- Its DDL transaction commits in the scratch database; data assertions run
-- inside a separate transaction which rolls back before dropping the table.
\ir ../../scripts/sandbox-only/evidence-report-send-attempts.sql

begin;
do $$
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='noshashi' and c.relname='sandbox_evidence_report_sends' and c.relrowsecurity)
  then raise exception 'FAILED: RLS not enabled'; end if;
  if has_table_privilege('anon','noshashi.sandbox_evidence_report_sends','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','noshashi.sandbox_evidence_report_sends','SELECT,INSERT,UPDATE,DELETE')
  then raise exception 'FAILED: client roles can access retained provider payload'; end if;
  if not has_table_privilege('service_role','noshashi.sandbox_evidence_report_sends','SELECT')
    or not has_table_privilege('service_role','noshashi.sandbox_evidence_report_sends','INSERT')
    or not has_table_privilege('service_role','noshashi.sandbox_evidence_report_sends','UPDATE')
    or has_table_privilege('service_role','noshashi.sandbox_evidence_report_sends','DELETE')
  then raise exception 'FAILED: service role privileges are not limited to select/insert/update'; end if;
  if exists (
    select 1 from pg_class c cross join lateral aclexplode(coalesce(c.relacl, acldefault('r',c.relowner))) a
    where c.oid='noshashi.sandbox_evidence_report_sends'::regclass and a.grantee=0
  ) then raise exception 'FAILED: PUBLIC retained payload grants'; end if;
end $$;

set local role service_role;
insert into noshashi.sandbox_evidence_report_sends (
 delivery_id,idempotency_key,request_body,request_sha256,provider_context_sha256,
 first_attempt_at,generated_at,report_sha256,ledger_indexes,state,provider_id
) values (
 'c4b41001-2677-4a44-b649-32f0c9d88436','noshashi-sandbox-report/v1/c4b41001-2677-4a44-b649-32f0c9d88436',
 '{"fixture":"no personal data"}',repeat('a',64),repeat('b',64),
 now(),now(),repeat('A',64),'{}','pending',null
);
do $$
begin
  begin
    update noshashi.sandbox_evidence_report_sends set request_sha256=repeat('Z',64);
    raise exception 'FAILED: invalid request digest accepted';
  exception when check_violation then null; end;
  begin
    update noshashi.sandbox_evidence_report_sends set provider_context_sha256=repeat('Z',64);
    raise exception 'FAILED: invalid context digest accepted';
  exception when check_violation then null; end;
  begin
    update noshashi.sandbox_evidence_report_sends set state='accepted',request_body=null;
    raise exception 'FAILED: acceptance without provider receipt';
  exception when check_violation then null; end;
  begin
    insert into noshashi.sandbox_evidence_report_sends select * from noshashi.sandbox_evidence_report_sends;
    raise exception 'FAILED: duplicate retained delivery accepted';
  exception when unique_violation then null; end;
end $$;

update noshashi.sandbox_evidence_report_sends
set state='accepted',provider_id='8072b304-712a-4d92-9437-569ddcb93365',request_body=null;
do $$
begin
  if not exists(select 1 from noshashi.sandbox_evidence_report_sends where state='accepted' and provider_id is not null and request_body is null)
  then raise exception 'FAILED: accepted attempt not persisted'; end if;
end $$;

reset role;
set local role anon;
do $$ begin
  begin
    perform count(*) from noshashi.sandbox_evidence_report_sends;
    raise exception 'FAILED: anon could read attempt table';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin
    perform count(*) from noshashi.sandbox_evidence_report_sends;
    raise exception 'FAILED: authenticated could read attempt table';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;

do $$ begin
  if exists(select 1 from noshashi.sandbox_evidence_report_sends)
  then raise exception 'FAILED: scratch fixture survived rollback'; end if;
end $$;
drop table noshashi.sandbox_evidence_report_sends;
do $$ begin
  if to_regclass('noshashi.sandbox_evidence_report_sends') is not null
  then raise exception 'FAILED: scratch table not removed'; end if;
end $$;
select 'SANDBOX REPORT SEND SQL TEST PASSED';

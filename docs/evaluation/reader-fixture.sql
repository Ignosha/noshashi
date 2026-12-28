-- Disposable fixture only. Run before reader.sql in an empty database.
create role authenticated;
create role anon;
create role service_role;
create schema auth;
create schema noshashi;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.claims')::jsonb$$;
create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
create type noshashi.member_role as enum ('compliance','viewer');
create function noshashi.has_org_role(org uuid, roles noshashi.member_role[]) returns boolean language sql as $$
 select org=(auth.jwt()->>'org')::uuid and (auth.jwt()->>'role')::noshashi.member_role=any(roles)
$$;
create table noshashi.policy_exceptions(id uuid primary key,organization_id uuid,requested_by uuid,case_id text,receipt_digest text,subject text,evidence jsonb,internal_note text);
insert into noshashi.policy_exceptions values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','test','digest','subject','{}','hidden');
grant usage on schema auth,noshashi to authenticated;
grant select on noshashi.policy_exceptions to authenticated;
alter table noshashi.policy_exceptions enable row level security;
create policy fixture on noshashi.policy_exceptions using (auth.jwt()->>'visible'='yes');

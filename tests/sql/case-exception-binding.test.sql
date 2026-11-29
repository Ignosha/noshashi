-- needs: 20260923230000_org_investigations.sql 20260929140000_exception_expiry.sql 20261129160000_case_exception_receipt_binding.sql
begin;
do $$
declare
  analyst uuid := gen_random_uuid();
  reviewer uuid := gen_random_uuid();
  tenant uuid := gen_random_uuid();
  subject_id text := repeat('r', 26);
  receipt text := repeat('A', 64);
  case_key text := 'case-evidence-fixture';
  opening text;
  previous_hash text;
  closure text;
  approval uuid;
  answer jsonb;
  sample record;
begin
  insert into auth.users (id,email) select id,id::text || '@example.invalid' from unnest(array[analyst,reviewer]) id;
  insert into noshashi.accounts (id,email) select id,email from auth.users where id in (analyst,reviewer) on conflict do nothing;
  insert into noshashi.organizations (id,name,slug) values (tenant,'Case fixture','case-evidence-fixture');
  insert into noshashi.organization_members (organization_id,account_id,role)
    values (tenant,analyst,'analyst'),(tenant,reviewer,'compliance');
  perform set_config('request.jwt.claims', jsonb_build_object('sub',analyst)::text, true);
  opening := jsonb_build_object('seq',0,'prev','GENESIS','kind','opened','at',now(),'actor',analyst,
    'linked',jsonb_build_object('digest',receipt,'subject',subject_id))::text;
  previous_hash := upper(encode(sha256(convert_to(opening,'UTF8')),'hex'));
  set local role authenticated;
  answer := noshashi.open_org_case(tenant,case_key,'Receipt review',subject_id,opening,previous_hash);
  if answer->>'ok' is distinct from 'true' then raise exception 'FAILED opening: %', answer; end if;
  reset role;

  for sample in select * from (values
    ('other receipt',repeat('B',64),null::text,interval '1 day',false),
    ('other case',receipt,'case-another',interval '1 day',false),
    ('expired',receipt,case_key,interval '-1 day',false),
    ('legacy expiry',receipt,case_key,null::interval,false),
    ('matching approval',receipt,null::text,interval '1 day',true)
  ) as scenarios(label,digest,case_id,remaining,eligible) loop
    insert into noshashi.policy_exceptions
      (organization_id,subject,receipt_digest,case_id,verdict,reason,evidence,requested_by,status,decided_by,decided_at,expires_at,requested_at)
      values (tenant,subject_id,sample.digest,sample.case_id,'hold','Case binding fixture','{"fixture":true}',analyst,
        'approved',reviewer,now()-interval '2 days',now()+sample.remaining,now()-interval '3 days')
      returning id into approval;
    closure := jsonb_build_object('seq',1,'prev',previous_hash,'kind','closed','at',now(),'actor',analyst,
      'outcome','exception-approved','text','Reviewed the receipt','exceptionId',approval)::text;
    set local role authenticated;
    answer := noshashi.append_org_case_event(case_key,closure,upper(encode(sha256(convert_to(closure,'UTF8')),'hex')));
    reset role;
    if (sample.eligible and answer->>'ok' is distinct from 'true')
       or (not sample.eligible and answer->>'code' is distinct from 'EXCEPTION_NOT_APPROVED') then
      raise exception 'FAILED %: %',sample.label,answer;
    end if;
  end loop;
  if (select count(*) from noshashi.org_case_events where case_id=case_key and kind='closed') <> 1
    then raise exception 'FAILED closure count'; end if;
  raise notice 'CASE EXCEPTION BINDING TEST PASSED';
end;
$$;
rollback;

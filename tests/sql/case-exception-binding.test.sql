-- needs: 20260923230000_org_investigations.sql 20260929140000_exception_expiry.sql 20261129160000_case_exception_receipt_binding.sql 20261129170000_signed_case_payment.sql 20261226090000_case_payment_claim.sql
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
  other_approval uuid;
  answer jsonb;
  sample record;
  verified jsonb := jsonb_build_object('source',subject_id,'caseId',case_key,'instructionDigest',repeat('a',64),'instructionKeyId',repeat('b',64),'transactionHash',repeat('F',64),'keyId',repeat('c',64),'evidenceDigest',repeat('d',64));
  attachment jsonb := jsonb_build_object('xrplPayment',jsonb_build_object(
    'instructionAttestation',jsonb_build_object('keyId',verified->>'instructionKeyId','schema','noshashi.case-payment-instruction.research.v2'),
    'transactionHash',verified->>'transactionHash','attestation',jsonb_build_object('keyId',verified->>'keyId'),
    'receipt',jsonb_build_object('evidenceDigest',verified->>'evidenceDigest',
      'evidence',jsonb_build_object('hash',verified->>'transactionHash','paymentSource',subject_id,'paymentDestination',subject_id))));
begin
  insert into auth.users (id,email) select id,id::text || '@example.invalid' from unnest(array[analyst,reviewer]) id;
  insert into noshashi.accounts (id,email) select id,email from auth.users where id in (analyst,reviewer) on conflict do nothing;
  insert into noshashi.organizations (id,name,slug) values (tenant,'Case fixture','case-evidence-fixture');
  insert into noshashi.organization_members (organization_id,account_id,role)
    values (tenant,analyst,'owner'),(tenant,reviewer,'compliance');
  perform set_config('request.jwt.claims', jsonb_build_object('sub',analyst)::text, true);
  opening := jsonb_build_object('seq',0,'prev','GENESIS','kind','opened','at',now(),'actor',analyst,
    'linked',jsonb_build_object('digest',receipt,'subject',subject_id))::text;
  previous_hash := upper(encode(sha256(convert_to(opening,'UTF8')),'hex'));
  set local role authenticated;
  answer := noshashi.open_org_case(tenant,case_key,'Receipt review',subject_id,opening,previous_hash);
  if answer->>'ok' is distinct from 'true' then raise exception 'FAILED opening: %', answer; end if;
  reset role;

  if has_function_privilege('authenticated','noshashi.approve_verified_case_payment(uuid,uuid,text,integer,jsonb)','EXECUTE')
    or has_function_privilege('anon','noshashi.approve_verified_case_payment(uuid,uuid,text,integer,jsonb)','EXECUTE')
    then raise exception 'FAILED verifier RPC grants'; end if;
  if has_table_privilege('authenticated','noshashi.case_payment_claim','INSERT')
    or has_table_privilege('anon','noshashi.case_payment_claim','SELECT')
    or has_table_privilege('service_role','noshashi.case_payment_claim','DELETE')
    then raise exception 'FAILED claim permissions'; end if;
  for sample in select * from (values
    ('other receipt',repeat('B',64),null::text,interval '1 day',false),
    ('other case',receipt,'case-another',interval '1 day',false),
    ('expired',receipt,case_key,interval '-1 day',false),
    ('legacy expiry',receipt,case_key,null::interval,false),
    ('missing verification',receipt,case_key,interval '1 day',false),
    ('matching approval',receipt,case_key,interval '1 day',true)
  ) as scenarios(label,digest,case_id,remaining,eligible) loop
    if sample.eligible then
      insert into noshashi.policy_exceptions(organization_id,subject,receipt_digest,case_id,verdict,reason,evidence,requested_by)
        values (tenant,subject_id,sample.digest,case_key,'hold','Case binding fixture',attachment,analyst) returning id into approval;
      insert into noshashi.policy_exceptions
        (organization_id,subject,receipt_digest,case_id,verdict,reason,evidence,requested_by)
        values (tenant,subject_id,sample.digest,'case-another','hold','Other case fixture',
          jsonb_set(attachment,'{xrplPayment,receipt,evidenceDigest}',to_jsonb(repeat('e',64))),analyst)
        returning id into other_approval;
      set local role service_role;
      answer := noshashi.approve_verified_case_payment(other_approval,reviewer,null,1,verified);
      if answer->>'code' is distinct from 'XRPL_RECEIPT_UNVERIFIED' then
        raise exception 'FAILED evidence from another case: %',answer;
      end if;
      reset role;
      if (select status from noshashi.policy_exceptions where id=other_approval) is distinct from 'pending'
         or exists (select 1 from noshashi.audit_log where entity_id=other_approval::text and action='exception.xrpl_verified')
        then raise exception 'FAILED rejected evidence changed review state'; end if;
      set local role service_role;
      answer := noshashi.approve_verified_case_payment(approval,reviewer,null,1,verified - 'keyId');
      if answer->>'code' is distinct from 'XRPL_RECEIPT_UNVERIFIED' then raise exception 'FAILED incomplete proof'; end if;
      answer := noshashi.approve_verified_case_payment(approval,reviewer,null,1,
        verified || jsonb_build_object('source',repeat('s',26)));
      if answer->>'code' is distinct from 'XRPL_RECEIPT_UNVERIFIED' then raise exception 'FAILED source mismatch'; end if;
      answer := noshashi.approve_verified_case_payment(approval,reviewer,null,1,
        verified || jsonb_build_object('caseId','different'));
      if answer->>'code' is distinct from 'XRPL_RECEIPT_UNVERIFIED' then raise exception 'FAILED case mismatch'; end if;
      answer := noshashi.approve_verified_case_payment(approval,analyst,null,1,verified);
      if answer->>'code' is distinct from 'FOUR_EYES_REQUIRED' then raise exception 'FAILED self approval: %',answer; end if;
      answer := noshashi.approve_verified_case_payment(approval,reviewer,null,1,verified);
      if answer->>'ok' is distinct from 'true' then raise exception 'FAILED verified approval: %',answer; end if;
      reset role;
      insert into noshashi.policy_exceptions(organization_id,subject,receipt_digest,case_id,verdict,reason,evidence,requested_by)
        values (tenant,subject_id,sample.digest,'case-replay','hold','Replayed payment fixture',attachment,analyst)
        returning id into other_approval;
      set local role service_role;
      answer := noshashi.approve_verified_case_payment(other_approval,reviewer,null,1,
        verified || jsonb_build_object('caseId','case-replay'));
      if answer->>'code' is distinct from 'XRPL_RECEIPT_UNVERIFIED' then raise exception 'FAILED replay'; end if;
      reset role;
      if (select status from noshashi.policy_exceptions where id=other_approval) is distinct from 'pending'
        then raise exception 'FAILED replay changed state'; end if;
    else
    insert into noshashi.policy_exceptions
      (organization_id,subject,receipt_digest,case_id,verdict,reason,evidence,requested_by,status,decided_by,decided_at,expires_at,requested_at)
      values (tenant,subject_id,sample.digest,sample.case_id,'hold','Case binding fixture',attachment,analyst,
        'approved',reviewer,now()-interval '2 days',now()+sample.remaining,now()-interval '3 days')
      returning id into approval;
      if sample.label <> 'missing verification' then
        insert into noshashi.audit_log(organization_id,actor_account_id,action,entity_type,entity_id,new_state)
          values(tenant,reviewer,'exception.xrpl_verified','policy_exception',approval::text,
            verified || jsonb_build_object('policyReceiptDigest',sample.digest,'caseId',sample.case_id));
      end if;
    end if;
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

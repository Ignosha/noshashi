-- Forward only. Preserve historical audit rows and reserve previously used hashes.
create table noshashi.case_payment_claim (
  organization_id uuid not null,
  transaction_hash text not null check (transaction_hash ~ '^[0-9A-F]{64}$'),
  primary key (organization_id, transaction_hash)
);
alter table noshashi.case_payment_claim enable row level security;
revoke all on noshashi.case_payment_claim from public, anon, authenticated, service_role;
insert into noshashi.case_payment_claim
select distinct organization_id, new_state->>'transactionHash' from noshashi.audit_log
where action='exception.xrpl_verified';

-- The authenticated reviewer is resolved by the Edge Function. Its verifier
-- reads the immutable request through the reviewer's session and supplies the
-- fingerprint from the independently configured public key.
create or replace function noshashi.approve_verified_case_payment(
  p_exception uuid, p_actor uuid, p_note text, p_expires_in_days integer, p_verified jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  exc noshashi.policy_exceptions;
  attachment jsonb;
  result jsonb;
begin
  select * into exc from noshashi.policy_exceptions where id = p_exception for update;
  if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
  attachment := exc.evidence->'xrplPayment';
  if not coalesce(
    p_verified->>'transactionHash' ~ '^[0-9A-F]{64}$'
    and p_verified->>'keyId' ~ '^[0-9a-f]{64}$' and p_verified->>'evidenceDigest' ~ '^[0-9a-f]{64}$'
    and length(trim(exc.case_id)) > 0 and exc.case_id = p_verified->>'caseId'
    and p_verified->>'instructionDigest' ~ '^[0-9a-f]{64}$'
    and p_verified->>'instructionKeyId' ~ '^[0-9a-f]{64}$'
    and p_verified->>'instructionKeyId' <> p_verified->>'keyId'
    and attachment #>> '{instructionAttestation,keyId}' = p_verified->>'instructionKeyId'
    and attachment #>> '{instructionAttestation,schema}' = 'noshashi.case-payment-instruction.research.v2'
    and attachment #>> '{receipt,evidence,paymentSource}' = p_verified->>'source'
    and p_verified->>'source' ~ '^r[1-9A-HJ-NP-Za-km-z]{24,34}$'
    and attachment->>'transactionHash' = p_verified->>'transactionHash'
    and attachment #>> '{receipt,evidence,hash}' = p_verified->>'transactionHash'
    and attachment #>> '{receipt,evidence,paymentDestination}' = exc.subject
    and attachment #>> '{receipt,evidenceDigest}' = p_verified->>'evidenceDigest'
    and attachment #>> '{attestation,keyId}' = p_verified->>'keyId', false)
  then return jsonb_build_object('ok',false,'code','XRPL_RECEIPT_UNVERIFIED'); end if;

  insert into noshashi.case_payment_claim values (exc.organization_id,p_verified->>'transactionHash')
    on conflict do nothing;
  if not found then return jsonb_build_object('ok',false,'code','XRPL_RECEIPT_UNVERIFIED'); end if;
  result := noshashi.decide_policy_exception(p_exception,p_actor,true,p_note,p_expires_in_days);
  if result->>'ok' = 'true' then
    insert into noshashi.audit_log(organization_id,actor_account_id,action,entity_type,entity_id,new_state)
    values (exc.organization_id,p_actor,'exception.xrpl_verified','policy_exception',exc.id::text,
      jsonb_build_object('transactionHash',p_verified->>'transactionHash','keyId',p_verified->>'keyId',
        'source',p_verified->>'source','caseId',exc.case_id,
        'instructionDigest',p_verified->>'instructionDigest','instructionKeyId',p_verified->>'instructionKeyId',
        'evidenceDigest',p_verified->>'evidenceDigest','policyReceiptDigest',exc.receipt_digest));
  else
    delete from noshashi.case_payment_claim
      where organization_id=exc.organization_id and transaction_hash=p_verified->>'transactionHash';
  end if;
  return result;
end;
$$;
revoke all on function noshashi.approve_verified_case_payment(uuid,uuid,text,integer,jsonb) from public, anon, authenticated;
grant execute on function noshashi.approve_verified_case_payment(uuid,uuid,text,integer,jsonb) to service_role;

-- Apply to future closure attempts. Existing events retain their original hashes.
create or replace function noshashi.org_case_event_refusal(
  p_org uuid, p_case text, p_body text, p_hash text, p_expect_seq integer, p_expect_prev text, p_closed boolean
)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  b jsonb;
  k text;
  at_ts timestamptz;
begin
  begin
    b := p_body::jsonb;
  exception when others then
    return 'MALFORMED';
  end;
  if jsonb_typeof(b) <> 'object' then return 'MALFORMED'; end if;
  if upper(encode(sha256(convert_to(p_body, 'UTF8')), 'hex')) <> coalesce(p_hash, '') then
    return 'HASH_MISMATCH';
  end if;
  if (b->>'seq') is distinct from p_expect_seq::text or (b->>'prev') is distinct from p_expect_prev then
    return 'CONFLICT';
  end if;
  if (b->>'actor') is distinct from (select auth.uid())::text then
    return 'ACTOR_MISMATCH';
  end if;
  begin
    at_ts := (b->>'at')::timestamptz;
  exception when others then
    return 'MALFORMED';
  end;
  if at_ts is null or abs(extract(epoch from (at_ts - now()))) > 300 then
    return 'CLOCK_SKEW';
  end if;

  k := b->>'kind';
  if k is null or k not in ('opened', 'note', 'status', 'priority', 'linked', 'assigned', 'closed', 'reopened') then
    return 'MALFORMED';
  end if;
  if (k = 'opened') <> (p_expect_seq = 0) then return 'MALFORMED'; end if;
  if p_closed and k <> 'reopened' then return 'CASE_CLOSED'; end if;
  if k = 'reopened' and not p_closed then return 'NOT_CLOSED'; end if;
  if k in ('closed', 'reopened') and length(trim(coalesce(b->>'text', ''))) < 10 then
    return 'RATIONALE_REQUIRED';
  end if;
  if k = 'note' and length(trim(coalesce(b->>'text', ''))) = 0 then return 'MALFORMED'; end if;
  if k = 'closed' then
    if coalesce(b->>'outcome', '') not in ('cleared', 'exception-approved', 'blocked', 'reported', 'no-action') then
      return 'MALFORMED';
    end if;
    if b->>'outcome' = 'exception-approved' and not exists (
      select 1 from noshashi.policy_exceptions x
      where x.id::text = b->>'exceptionId' and x.organization_id = p_org and x.status = 'approved'
        and exists (
          select 1 from noshashi.audit_log a
          where a.organization_id = x.organization_id and a.actor_account_id = x.decided_by
            and a.entity_type = 'policy_exception' and a.entity_id = x.id::text
            and a.action = 'exception.xrpl_verified'
            and a.new_state->>'caseId' = p_case
            and a.new_state->>'instructionDigest' ~ '^[0-9a-f]{64}$'
            and a.new_state->>'instructionKeyId' = x.evidence #>> '{xrplPayment,instructionAttestation,keyId}'
            and a.new_state->>'source' = x.evidence #>> '{xrplPayment,receipt,evidence,paymentSource}'
            and a.new_state->>'policyReceiptDigest' = x.receipt_digest
            and a.new_state->>'evidenceDigest' = x.evidence #>> '{xrplPayment,receipt,evidenceDigest}'
            and a.new_state->>'transactionHash' = x.evidence #>> '{xrplPayment,transactionHash}'
            and a.new_state->>'keyId' = x.evidence #>> '{xrplPayment,attestation,keyId}'
        )
        and x.expires_at > statement_timestamp()
        and x.case_id = p_case
        and exists (
          select 1 from noshashi.org_cases c
          join noshashi.org_case_events e on e.case_id = c.id and e.organization_id = c.organization_id
          where c.id = p_case and c.organization_id = p_org and c.subject = x.subject
            and e.kind in ('opened', 'linked')
            and e.body::jsonb #>> '{linked,subject}' = x.subject
            and e.body::jsonb #>> '{linked,digest}' = x.receipt_digest
        )
    ) then
      return 'EXCEPTION_NOT_APPROVED';
    end if;
  end if;
  return null;
end;
$$;

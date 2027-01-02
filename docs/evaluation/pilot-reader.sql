-- Evaluation candidate only. Requires member RLS and an approved compliance role.
BEGIN;
CREATE FUNCTION public.pilot_review_case(exception_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $body$
  SELECT jsonb_build_object('reviewer_id', auth.uid(), 'id', e.id, 'organization_id', e.organization_id,
    'requested_by', e.requested_by, 'case_id', e.case_id,
    'receipt_digest', e.receipt_digest, 'subject', e.subject, 'evidence', e.evidence)
  FROM noshashi.policy_exceptions e
  WHERE e.id = exception_id
    AND auth.jwt()->>'aal' = 'aal2'
    AND e.requested_by <> auth.uid()
    AND noshashi.has_org_role(e.organization_id, ARRAY['compliance'::noshashi.member_role])
$body$;
REVOKE ALL ON FUNCTION public.pilot_review_case(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pilot_review_case(uuid) TO authenticated;
COMMIT;

-- Disposable same-database evaluation only. Install after pilot-claims.sql.
BEGIN;
DO $guard$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='noshashi.organization_members'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='noshashi.policy_exceptions'::regclass) THEN
    RAISE EXCEPTION 'Reviewer tables require row security';
  END IF;
END $guard$;
-- Convert only an empty fixture. Never infer historical ownership from today's login.
ALTER TABLE pilot_review.claims
  ADD COLUMN organization_id uuid NOT NULL,
  ADD COLUMN reviewer_id uuid NOT NULL,
  ADD COLUMN exception_id uuid NOT NULL,
  ADD COLUMN evidence_digest text NOT NULL CHECK (evidence_digest ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT reviewed_payment_once UNIQUE (organization_id, hash);
REVOKE ALL ON pilot_review.claims FROM pilot_recorder;
REVOKE INSERT(hash,delivery,key_id) ON pilot_review.claims FROM pilot_recorder;
CREATE ROLE pilot_review_writer NOLOGIN;
CREATE ROLE pilot_review_host NOLOGIN;
CREATE TABLE pilot_review.bindings (
  login name PRIMARY KEY,
  organization_id uuid UNIQUE NOT NULL
);
GRANT USAGE ON SCHEMA pilot_review TO pilot_review_writer, pilot_review_host;
GRANT USAGE ON SCHEMA noshashi TO pilot_review_writer;
-- FOR SHARE requires UPDATE privilege on at least one column.
GRANT SELECT, UPDATE(login) ON pilot_review.bindings TO pilot_review_writer;
GRANT SELECT, UPDATE(account_id) ON noshashi.organization_members TO pilot_review_writer;
GRANT SELECT, UPDATE(id) ON noshashi.policy_exceptions TO pilot_review_writer;
-- Lock only the tenant selected by the original database login.
-- The UPDATE policies permit FOR SHARE but reject new row versions.
CREATE POLICY locked_review_read ON noshashi.policy_exceptions FOR SELECT TO pilot_review_writer
  USING (organization_id = (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user));
CREATE POLICY locked_review_share ON noshashi.policy_exceptions FOR UPDATE TO pilot_review_writer
  USING (organization_id = (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user))
  WITH CHECK (false);
CREATE POLICY locked_member_read ON noshashi.organization_members FOR SELECT TO pilot_review_writer
  USING (role = 'compliance' AND organization_id = (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user));
CREATE POLICY locked_member_share ON noshashi.organization_members FOR UPDATE TO pilot_review_writer
  USING (role = 'compliance' AND organization_id = (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user))
  WITH CHECK (false);
GRANT SELECT, INSERT ON pilot_review.claims TO pilot_review_writer;
CREATE POLICY reviewed_claim ON pilot_review.claims TO pilot_review_writer
  USING (institution = session_user AND organization_id =
    (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user))
  WITH CHECK (institution = session_user AND organization_id =
    (SELECT b.organization_id FROM pilot_review.bindings b WHERE b.login = session_user));

CREATE FUNCTION pilot_review.record_case(
  payment text, delivery_id text, signing_key text, expected_login text,
  reviewer uuid, snapshot jsonb
) RETURNS SETOF pilot_review.claims
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH authorized AS MATERIALIZED (
    SELECT b.organization_id, m.account_id AS reviewer_id, e.id AS exception_id,
      e.evidence #>> '{xrplPayment,receipt,evidenceDigest}' AS evidence_digest
    FROM pilot_review.bindings b
    JOIN noshashi.organization_members m ON m.organization_id=b.organization_id
    JOIN noshashi.policy_exceptions e ON e.organization_id=b.organization_id
    WHERE b.login=session_user AND session_user::text=expected_login
      AND m.account_id=reviewer AND m.role='compliance'
      AND e.id=(snapshot->>'id')::uuid AND e.requested_by<>reviewer
      AND e.evidence #>> '{xrplPayment,transactionHash}' = payment
      AND jsonb_build_object('reviewer_id',m.account_id,'id',e.id,'organization_id',e.organization_id,
        'requested_by',e.requested_by,'case_id',e.case_id,'receipt_digest',e.receipt_digest,
        'subject',e.subject,'evidence',e.evidence) = snapshot
    FOR SHARE OF b,m,e
  )
  INSERT INTO pilot_review.claims
    (institution,hash,delivery,key_id,organization_id,reviewer_id,exception_id,evidence_digest)
  SELECT session_user,payment,delivery_id,signing_key,organization_id,
    reviewer_id,exception_id,evidence_digest FROM authorized
  RETURNING *
$$;
ALTER FUNCTION pilot_review.record_case(text,text,text,text,uuid,jsonb) OWNER TO pilot_review_writer;
REVOKE ALL ON FUNCTION pilot_review.record_case(text,text,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pilot_review.record_case(text,text,text,text,uuid,jsonb) TO pilot_review_host;
COMMIT;

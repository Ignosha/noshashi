-- One-off scratch-only migration rehearsal. Invoked inside disposable
-- Postgres container on an exact restored, encrypted backup. Never live.
\set ON_ERROR_STOP on
BEGIN;

DO $check$
BEGIN
  IF inet_server_addr() IS NOT NULL OR current_user <> 'postgres'
     OR current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_NOT_LOCAL_SOCKET';
  END IF;
  IF to_regclass('noshashi.update_subscribers') IS NULL
     OR to_regprocedure('public.noshashi_subscribe(text,text)') IS NULL
     OR to_regprocedure('public.noshashi_unsubscribe(uuid)') IS NULL
     OR to_regprocedure('public.noshashi_confirm_subscription(uuid)') IS NOT NULL
     OR to_regprocedure('public.noshashi_update_recipients(uuid,integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_NEWSLETTER_SCHEMA_NOT_LEGACY';
  END IF;
  IF md5(pg_get_functiondef('public.noshashi_subscribe(text,text)'::regprocedure))
         <> '36d0984df88a56961910068deb2edb15'
     OR md5(pg_get_functiondef('public.noshashi_unsubscribe(uuid)'::regprocedure))
         <> 'efe6257e8c3be860b22ddbc943c7107b' THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_FUNCTION_DEFINITION_MISMATCH';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema='noshashi' AND table_name='update_subscribers'
                AND column_name IN ('confirmed_at','confirm_token','confirm_sent_at')) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_OPT_IN_ALREADY_APPLIED';
  END IF;
END
$check$;

-- pg_dump deliberately omits ACLs. Reproduce the separately verified
-- production catalog ACL on these two functions, on scratch only.
REVOKE ALL ON FUNCTION public.noshashi_subscribe(text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.noshashi_unsubscribe(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.noshashi_subscribe(text,text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.noshashi_unsubscribe(uuid) TO anon, authenticated, service_role;

CREATE TEMP TABLE pre_newsletter_rows ON COMMIT DROP AS
  SELECT id,email,source,token,created_at,unsubscribed_at FROM noshashi.update_subscribers;
CREATE TEMP TABLE pre_newsletter_rpcs ON COMMIT DROP AS
  SELECT p.proname,p.oid,pg_get_functiondef(p.oid) AS def,p.proacl::text AS acl
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname IN ('noshashi_subscribe','noshashi_unsubscribe');

SAVEPOINT before_candidate;
\ir newsletter-opt-in.sql

DO $check$
BEGIN
  IF EXISTS (
    (SELECT id,email,source,token,created_at,unsubscribed_at FROM noshashi.update_subscribers
      EXCEPT ALL SELECT * FROM pre_newsletter_rows)
    UNION ALL
    (SELECT * FROM pre_newsletter_rows EXCEPT ALL
      SELECT id,email,source,token,created_at,unsubscribed_at FROM noshashi.update_subscribers)
  ) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_LEGACY_DATA_CHANGED';
  END IF;
  IF EXISTS (SELECT 1 FROM noshashi.update_subscribers WHERE confirmed_at IS NOT NULL OR confirm_sent_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.noshashi_update_recipients()) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_UNCONFIRMED_RECIPIENTS';
  END IF;
  IF has_function_privilege('anon','public.noshashi_subscribe(text,text)','execute')
     OR has_function_privilege('authenticated','public.noshashi_subscribe(text,text)','execute')
     OR has_function_privilege('anon','public.noshashi_confirm_subscription(uuid)','execute')
     OR has_function_privilege('authenticated','public.noshashi_confirm_subscription(uuid)','execute')
     OR has_function_privilege('anon','public.noshashi_update_recipients(uuid,integer)','execute')
     OR has_function_privilege('authenticated','public.noshashi_update_recipients(uuid,integer)','execute')
     OR NOT has_function_privilege('service_role','public.noshashi_subscribe(text,text)','execute')
     OR NOT has_function_privilege('service_role','public.noshashi_confirm_subscription(uuid)','execute')
     OR NOT has_function_privilege('service_role','public.noshashi_update_recipients(uuid,integer)','execute')
     OR NOT has_function_privilege('anon','public.noshashi_unsubscribe(uuid)','execute') THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_ACL_MISMATCH';
  END IF;
END
$check$;

ROLLBACK TO SAVEPOINT before_candidate;

DO $check$
BEGIN
  IF EXISTS (
    (SELECT id,email,source,token,created_at,unsubscribed_at FROM noshashi.update_subscribers
       EXCEPT ALL SELECT * FROM pre_newsletter_rows)
    UNION ALL
    (SELECT * FROM pre_newsletter_rows EXCEPT ALL
       SELECT id,email,source,token,created_at,unsubscribed_at FROM noshashi.update_subscribers)
  ) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_ROLLBACK_ROW_MISMATCH';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pre_newsletter_rpcs r
      LEFT JOIN pg_proc p ON p.oid=r.oid
     WHERE p.oid IS NULL OR pg_get_functiondef(p.oid) IS DISTINCT FROM r.def
           OR p.proacl::text IS DISTINCT FROM r.acl
  ) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_ROLLBACK_RPC_MISMATCH';
  END IF;
  IF to_regprocedure('public.noshashi_confirm_subscription(uuid)') IS NOT NULL
     OR to_regprocedure('public.noshashi_update_recipients(uuid,integer)') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema='noshashi' AND table_name='update_subscribers'
                    AND column_name IN ('confirmed_at','confirm_token','confirm_sent_at')) THEN
    RAISE EXCEPTION 'NOSHASHI_RESTORE_ROLLBACK_SCHEMA_MISMATCH';
  END IF;
END
$check$;

-- Rollback all scratch-only grants/temp tables, including the simulated old ACL.
ROLLBACK;

-- Disposable evaluation database only. Run once as a separate schema owner.
BEGIN;
CREATE SCHEMA pilot_review;
REVOKE ALL ON SCHEMA pilot_review FROM PUBLIC;
CREATE ROLE pilot_recorder NOLOGIN;
CREATE TABLE pilot_review.claims (
  institution name NOT NULL DEFAULT current_user,
  hash text NOT NULL CHECK (hash ~ '^[A-F0-9]{64}$'),
  delivery text NOT NULL CHECK (delivery ~ '^[a-f0-9]{32}$'),
  key_id text NOT NULL CHECK (key_id ~ '^[a-f0-9]{64}$'),
  PRIMARY KEY (institution, hash)
);
ALTER TABLE pilot_review.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE pilot_review.claims FORCE ROW LEVEL SECURITY;
CREATE POLICY own_claims ON pilot_review.claims TO pilot_recorder
  USING (institution = current_user) WITH CHECK (institution = current_user);
GRANT USAGE ON SCHEMA pilot_review TO pilot_recorder;
GRANT SELECT, INSERT (hash, delivery, key_id) ON pilot_review.claims TO pilot_recorder;
COMMIT;

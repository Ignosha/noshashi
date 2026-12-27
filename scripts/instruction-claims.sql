-- Disposable evaluation database only. No grants or production migration.
CREATE SCHEMA noshashi_review;
REVOKE ALL ON SCHEMA noshashi_review FROM PUBLIC;
CREATE TABLE noshashi_review.instruction_claim (
  tenant text NOT NULL,
  nonce text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant, nonce)
);
REVOKE ALL ON noshashi_review.instruction_claim FROM PUBLIC;

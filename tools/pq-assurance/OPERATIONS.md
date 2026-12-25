# Migration assurance verification

## Public evidence API

Use https://xiurbiwuwcfowqnpmwki.supabase.co/functions/v1/noshashi-pq-assurance with an Authorization Bearer project JWT. The legacy anonymous JWT is accepted. This is a public metadata service. Never send identifiers, keys or customer records.

GET reads a validated XRPL ledger from xrplcluster.com and the latest Stellar ledger from Horizon. It returns 503 and HOLD on missing, malformed or stale observations. An observation is a single provider report. It does not establish account readiness, ledger consensus or quantum resistance.

POST one JSON object from example.json with Content-Type application/json. Check assessment.status even on HTTP 200. Treat non-200 and malformed responses as unavailable. This endpoint checks declarations only. Run node supabase/functions/noshashi-pq-assurance/test.mjs from repository root with Node 22+ to test offline.

## Rotation and devices

Run python3 recovery.py to verify the software key switch. The test assumes the policy switch was authorized. Backup restoration, authorization quorum, ledger finality and rollback require separate evidence.

For a disposable device test key, independently record the SHA-256 fingerprint of its DER SubjectPublicKeyInfo. Generate a fresh nonce with openssl rand -hex 32. Have the lab device sign the ASCII prefix NOSHASHI/device/v1/ followed by the 32 decoded nonce bytes, no newline, using the pure signature algorithm. Never use a production wallet. Record unsupported raw signing as untested. Run python3 device.py ALGORITHM public.der TRUSTED_HEX signature.bin NONCE_HEX once per challenge. Reject nonzero exits. Retain firmware, algorithm, device provenance and challenge records separately. A signature alone cannot prove physical origin.

## Acceptance gates

An independent reviewer should repeat the tests with separate implementations and standard vectors, verify signer policy and downgrade behavior, inspect provider failures and validate the recovery drill on representative hardware. Record unresolved issues, reviewer identity, scope and tested revision. Never use an offline GO as funds authorization. No customer certification has been issued.

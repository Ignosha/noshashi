# NOSHASHI offline migration rehearsal

Run from this directory with Python 3.10+ and OpenSSL 3.5 with the default provider on a trusted local machine.

```sh
python3 -m unittest -v
python3 rehearsal.py example.json --samples 10 > report.json
```

The example deliberately exits 1. XRPL permits a legacy fallback in the fictional inventory. Stellar has an untested recovery path and classical signing. Neither record describes the network itself.

Use only public metadata. Supply one JSON object per network and role in an array. Allowed networks are XRPL and Stellar. Roles are payment, recovery, admin and validator. Algorithms are ED25519, ECDSA-secp256k1, ML-DSA-44, SLH-DSA-SHA2-128s and unknown. Set fallback to true if classical signing alone can bypass the new policy. Both flags must be booleans. Omit secrets and wallet identifiers.

Each row evaluates declarations only. GO means the listed signer is post-quantum, recovery is reported tested and fallback is disabled. HOLD means incomplete recovery testing or classical/unknown signing. Legacy bypass produces NO-GO. The tool cannot discover missing roles or confirm these declarations. Exit 0 means all listed rows and tests passed, 1 indicates NO-GO or execution failure and 2 indicates HOLD or usage error. Treat missing or invalid output as failure.

The separate rehearsal generates temporary keys and requires Ed25519 plus each post-quantum algorithm in turn over identical synthetic bytes. It never connects to a network. CLI timings include process startup and file access. The sample report records one local run. Its SHA-256 checksum detects accidental changes only. Run the unit tests to check it.

No ledger transaction encoding, real account discovery, hardware custody validation, independent known-answer vectors or recovery execution is included. A passing rehearsal cannot certify a wallet, network or production migration.

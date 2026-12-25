"""Offline signing rehearsal. Run python3 rehearsal.py --help."""
import argparse
import hashlib
import json
import statistics
import subprocess
import tempfile
import time
from pathlib import Path

ALGS = ("ED25519", "ML-DSA-44", "SLH-DSA-SHA2-128s")
FIELDS = {"network", "role", "algorithm", "fallback", "recovery_tested"}


def assess(rows):
    """Evaluate operator declarations only. Never authorize a transaction."""
    if type(rows) is not list or not rows:
        raise ValueError("Expected a nonempty array")
    findings = []
    seen = set()
    for row in rows:
        if (type(row) is not dict or set(row) != FIELDS
                or row["network"] not in ("XRPL", "Stellar")
                or row["role"] not in ("payment", "recovery", "admin", "validator")
                or row["algorithm"] not in (*ALGS, "ECDSA-secp256k1", "unknown")
                or any(type(row[k]) is not bool for k in ("fallback", "recovery_tested"))):
            raise ValueError("Invalid inventory entry. See README")
        key = row["network"], row["role"]
        if key in seen:
            raise ValueError("Duplicate network and role")
        seen.add(key)
        reasons = []
        if row["fallback"]:
            reasons.append("Legacy-only authorization allowed")
        if row["algorithm"] not in ALGS[1:]:
            reasons.append("Classical or unidentified signer")
        if not row["recovery_tested"]:
            reasons.append("Recovery untested")
        findings.append({**row, "reasons": reasons,
                         "status": "NO-GO" if row["fallback"] else
                         "HOLD" if reasons else "GO"})
    return findings


def run(folder, *args):
    return subprocess.run(["openssl", *args], capture_output=True,
                          cwd=folder, check=True).stdout


def rehearse(samples):
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        message = folder / "intent"
        original = b"NOSHASHI/rehearsal/v1|sandbox|recipient=A|amount=1|nonce=42"
        message.write_bytes(original)
        results = {}
        checks = {}

        def verify(alg):
            try:
                run(folder, "pkeyutl", "-verify", "-rawin", "-pubin",
                    "-inkey", alg+".pub", "-in", "intent", "-sigfile", alg+".sig")
                return True
            except subprocess.CalledProcessError as error:
                if error.returncode == 1 and b"Signature Verification Failure" in error.stdout:
                    return False
                raise

        def hybrid(pq, present):
            return all(a in present and verify(a) for a in ("ED25519", pq))

        for alg in ALGS:
            run(folder, "genpkey", "-algorithm", alg, "-out", alg+".key")
            run(folder, "pkey", "-in", alg+".key", "-pubout", "-out", alg+".pub")
            sign, check = [], []
            for _ in range(samples):
                start = time.perf_counter_ns()
                run(folder, "pkeyutl", "-sign", "-rawin", "-inkey", alg+".key",
                    "-in", "intent", "-out", alg+".sig")
                mid = time.perf_counter_ns()
                if not verify(alg):
                    raise RuntimeError("Valid signature rejected")
                sign.append((mid-start)/1e6)
                check.append((time.perf_counter_ns()-mid)/1e6)
            results[alg] = dict(signature_bytes=(folder/(alg+".sig")).stat().st_size,
                                median_sign_ms=statistics.median(sign),
                                median_verify_ms=statistics.median(check))
        for pq in ALGS[1:]:
            pair = ("ED25519", pq)
            cases = {"valid": hybrid(pq, pair),
                     "classical_only_rejected": not hybrid(pq, pair[:1]),
                     "pq_only_rejected": not hybrid(pq, pair[1:])}
            message.write_bytes(original.replace(b"amount=1", b"amount=2"))
            cases["changed_amount_rejected"] = all([not verify(a) for a in pair])
            message.write_bytes(original)
            for alg in pair:
                sig = folder/(alg+".sig")
                data = sig.read_bytes()
                sig.write_bytes(bytes([data[0] ^ 1])+data[1:])
                cases[alg+"_corrupt_rejected"] = not hybrid(pq, pair)
                sig.write_bytes(data)
            checks[pq] = cases
        return {"openssl": run(folder, "version").decode().strip(),
                "samples_per_algorithm": samples, "cli_timings": results,
                "hybrid_checks": checks}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path, help="Public metadata JSON only")
    parser.add_argument("--samples", type=int, default=5)
    args = parser.parse_args()
    if not 1 <= args.samples <= 100:
        parser.error("Use 1 to 100 samples")
    rows = assess(json.loads(args.inventory.read_text()))
    report = rehearse(args.samples)
    passed = all(all(group.values()) for group in report["hybrid_checks"].values())
    report.update(scope="Offline synthetic rehearsal only", inventory=rows,
                  rehearsal="GO" if passed else "NO-GO", production_authorized=False)
    digest = hashlib.sha256(json.dumps(report, sort_keys=True).encode()).hexdigest()
    print(json.dumps(dict(report=report, sha256=digest), indent=2))
    raise SystemExit(1 if not passed or any(r["status"] == "NO-GO" for r in rows)
                     else 2 if any(r["status"] == "HOLD" for r in rows) else 0)

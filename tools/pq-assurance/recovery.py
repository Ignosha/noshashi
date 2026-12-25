"""Rehearse a local key rollover with generated keys and a test-only challenge."""
from pathlib import Path
from tempfile import TemporaryDirectory
from rehearsal import run
import json
import subprocess


def exercise():
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "challenge").write_bytes(b"NOSHASHI/recovery/v1/local-only")
        for identity, alg in (("legacy", "ED25519"), ("lost", "ML-DSA-44"),
                              ("backup", "ML-DSA-44")):
            run(root, "genpkey", "-algorithm", alg, "-out", identity+".key")
            run(root, "pkey", "-in", identity+".key", "-pubout", "-out", identity+".pub")
            run(root, "pkeyutl", "-sign", "-rawin", "-in", "challenge",
                "-inkey", identity+".key", "-out", identity+".sig")
            (root / (identity+".key")).unlink()

        def valid(key, signature):
            try:
                run(root, "pkeyutl", "-verify", "-rawin", "-pubin", "-in", "challenge",
                    "-inkey", key+".pub", "-sigfile", signature+".sig")
                return True
            except subprocess.CalledProcessError as exc:
                if exc.returncode == 1 and b"Signature Verification Failure" in exc.stdout:
                    return False
                raise

        def accepted(active, presented):
            return valid("legacy", "legacy") and valid(active, presented)

        return {"original_accepted": accepted("lost", "lost"),
                "backup_rejected_before_switch": not accepted("lost", "backup"),
                "backup_accepted_after_switch": accepted("backup", "backup"),
                "retired_rejected": not accepted("backup", "lost")}


if __name__ == "__main__":
    results = exercise()
    print(json.dumps(results, indent=2))
    raise SystemExit(0 if all(results.values()) else 1)

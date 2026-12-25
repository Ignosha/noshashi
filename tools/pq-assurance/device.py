"""Check detached raw signatures from a lab device against a pinned public key."""
import argparse
import hashlib
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
from rehearsal import run

LENGTHS = {"ED25519": 64, "ML-DSA-44": 2420, "SLH-DSA-SHA2-128s": 7856}

if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("algorithm", choices=LENGTHS)
    cli.add_argument("public_der", type=Path)
    cli.add_argument("fingerprint", help="Trusted SHA256 hex of SPKI DER")
    cli.add_argument("signature", type=Path)
    cli.add_argument("nonce", help="32 fresh random bytes in lowercase hex")
    args = cli.parse_args()
    key = args.public_der.read_bytes()
    if not secrets.compare_digest(hashlib.sha256(key).hexdigest(), args.fingerprint):
        cli.error("Untrusted key")
    nonce = bytes.fromhex(args.nonce)
    if len(nonce) != 32 or nonce.hex() != args.nonce:
        cli.error("Invalid nonce")
    sig = args.signature.read_bytes()
    if len(sig) != LENGTHS[args.algorithm]:
        cli.error("Unexpected signature length")
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root/"public.der").write_bytes(key)
        (root/"signature").write_bytes(sig)
        (root/"challenge").write_bytes(b"NOSHASHI/device/v1/"+nonce)
        run(root, "pkeyutl", "-verify", "-pubin", "-keyform", "DER",
            "-inkey", "public.der", "-rawin", "-sigfile", "signature", "-in", "challenge")
        print("Challenge signature verified. Device origin and certification unverified.")

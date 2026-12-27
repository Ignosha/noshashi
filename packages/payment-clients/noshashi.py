"""Python 3.10+ server client. HTTP and malformed responses raise exceptions."""
import json
import re
from dataclasses import asdict, dataclass
from http.client import HTTPSConnection
from typing import Literal

@dataclass(frozen=True)
class Payment:
    chain: str
    asset: str
    recipient: str
    amount: str
    sender: str | None = None
    locale: str = "en"
    region: str | None = None

@dataclass(frozen=True)
class Verification:
    verdict: Literal["GO", "HOLD", "NO-GO"]
    risk_score: int
    reasons: list[dict[str, str]]
    ledger_context: dict[str, str | None]
    evidence: dict[str, str]

def verify_payment(payment: Payment, key: str) -> Verification:
    if not key or not isinstance(payment.amount, str):
        raise ValueError("Expected a bearer key and decimal string")
    conn = HTTPSConnection("www.noshashi.app", timeout=30)
    try:
        body = json.dumps({k:v for k,v in asdict(payment).items() if v is not None})
        conn.request("POST", "/v1/verify-payment", body, {
            "Authorization": "Bearer " + key, "Content-Type": "application/json"})
        result = conn.getresponse()
        if result.status != 200:
            raise RuntimeError(f"Verification HTTP {result.status}")
        v = Verification(**json.loads(result.read(65537)))
    finally:
        conn.close()
    if (v.verdict not in ("GO", "HOLD", "NO-GO") or type(v.risk_score) is not int
        or not 0 <= v.risk_score <= 100 or not isinstance(v.reasons, list)
        or v.ledger_context["chain"] != payment.chain or v.evidence["schema_version"] != "1.0.0"
        or not re.fullmatch("[A-F0-9]{64}", v.evidence["canonical_payload_hash_sha256"])
        or v.verdict == "GO" and (v.risk_score >= 50 or not v.ledger_context["timestamp_utc"]
        or not v.ledger_context["ledger_index_or_block"]
        or v.ledger_context["finality_status"] not in ("finalized", "validated")
        or any(x["severity"] != "info" for x in v.reasons))):
        raise ValueError("Invalid verification")
    return v

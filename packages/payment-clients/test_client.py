import json
import unittest
from unittest.mock import patch
from noshashi import Payment, verify_payment

class ClientTest(unittest.TestCase):
    @patch("noshashi.HTTPSConnection")
    def test_verification(self, connection):
        value = dict(verdict="HOLD", risk_score=50, reasons=[],
                     ledger_context=dict(chain="base"),
                     evidence=dict(schema_version="1.0.0", canonical_payload_hash_sha256="A"*64))
        response = connection.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = json.dumps(value).encode()
        payment = Payment("base", "0x"+"1"*40, "0x"+"2"*40, "0.000000000000000001")
        self.assertEqual(verify_payment(payment, "fixture").verdict, "HOLD")
        args = connection.return_value.request.call_args.args
        self.assertEqual(json.loads(args[2])["amount"], payment.amount)
        response.status = 401
        with self.assertRaises(RuntimeError):
            verify_payment(payment, "bad")

if __name__ == "__main__":
    unittest.main()

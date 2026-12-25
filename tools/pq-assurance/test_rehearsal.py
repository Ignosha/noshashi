import hashlib
import json
import unittest
from pathlib import Path
from rehearsal import assess, rehearse


class Tests(unittest.TestCase):
    def test_inventory(self):
        row = dict(network="Stellar", role="admin", algorithm="ML-DSA-44",
                   recovery_tested=True, fallback=False)
        for expected, changes in [("GO", {}), ("NO-GO", dict(fallback=True)),
                                  ("HOLD", dict(recovery_tested=False)),
                                  ("HOLD", dict(algorithm="unknown"))]:
            self.assertEqual(assess([{**row, **changes}])[0]["status"], expected)
        for invalid in ([], [row, row], [dict(row, fallback="false")],
                        [dict(row, extra="unexpected")]):
            with self.assertRaises(ValueError):
                assess(invalid)

    def test_signatures(self):
        result = rehearse(1)
        self.assertEqual([r["signature_bytes"] for r in result["cli_timings"].values()],
                         [64, 2420, 7856])
        self.assertEqual(len(result["hybrid_checks"]), 2)
        for cases in result["hybrid_checks"].values():
            self.assertEqual(len(cases), 6)
            self.assertTrue(all(cases.values()))

    def test_sample_checksum(self):
        envelope = json.loads(Path(__file__).with_name("sample-report.json").read_text())
        data = json.dumps(envelope["report"], sort_keys=True).encode()
        self.assertEqual(hashlib.sha256(data).hexdigest(), envelope["sha256"])

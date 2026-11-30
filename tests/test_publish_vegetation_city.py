"""The new-city publisher verifies the accepted pointer chain before writing; it refuses unauthorized or unaccepted cities."""
import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/publish-vegetation-city.py"
spec = importlib.util.spec_from_file_location("publish_city", SCRIPT)
pub = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pub)


class PublishVegetationCity(unittest.TestCase):
    def test_accepted_miami_chain_verifies(self):
        if not (pub.RECEIPTS / "miami.json").is_file():
            self.skipTest("Miami receipt not present")
        v = pub.verify("miami")
        self.assertEqual(v["acceptance_sha256"], "871f20d31deb48a63670053a4d5111ff41bae4263b5fc2208a124061ee595bad")
        self.assertEqual(len(v["items"]), 10)
        block = pub.imagery_block(v)
        self.assertEqual(block["registration"]["query"]["sortby"], [{"field": "id", "direction": "desc"}])
        self.assertEqual(block["period"], "2017")

    def test_unauthorized_or_unaccepted_cities_are_refused(self):
        for city in ["phoenix", "tampa", "philadelphia"]:
            with self.assertRaises(SystemExit):
                pub.verify(city)
        pending = [c for c in pub.ALLOWED if not (pub.RECEIPTS / f"{c}.json").is_file()]
        if pending:
            with self.assertRaises(SystemExit):
                pub.verify(pending[0])


if __name__ == "__main__":
    unittest.main()

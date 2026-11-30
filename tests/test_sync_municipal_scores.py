"""The municipal score sync validates the accepted feed and copies it unchanged; mutated copies exist only in temp folders."""
import copy
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/sync-municipal-scores.py"
spec = importlib.util.spec_from_file_location("sync_scores", SCRIPT)
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


class SyncMunicipalScores(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.source = sync.DEST
        self.feed = json.loads(self.source.read_text())
        self.status = self.dir / "accepted.json"
        self.status.write_text(json.dumps({
            "verified_private_feed_sha256": sync.sha(self.source),
            "errors": {},
            "regions_with_four_measures": self.feed["status"]["greenery_rows_with_four_measures"],
            "pending_regions": self.feed["status"]["pending_regions"],
            "greenery_ranking_ready": self.feed["status"]["greenery_ranking_ready"],
        }))

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, data):
        p = self.dir / "feed.json"
        p.write_text(json.dumps(data))
        return p

    def test_actual_feed_is_valid_and_progress_adds_up(self):
        # The feed advances as accepted cities are adopted; the invariants hold at every step.
        r = sync.validate(self.source)
        self.assertGreaterEqual(r["measured"], 6)
        self.assertEqual(r["measured"] + len(r["pending"]), 16)
        self.assertEqual(r["solar"], 3)
        self.assertEqual(r["ready"], r["measured"] == 16 and r["ready"])

    def test_only_the_verified_feed_is_copied(self):
        status = json.loads(self.status.read_text())
        sync.verified_status(self.source, self.status)
        for bad in [dict(status, verified_private_feed_sha256="0" * 64), dict(status, errors={"houston": "adoption failed"})]:
            p = self.dir / "status.json"
            p.write_text(json.dumps(bad))
            with self.assertRaises(sync.Waiting):
                sync.verified_status(self.source, p)
            self.assertEqual(sync.main(["--source", str(self.source), "--status", str(p), "--dest", str(self.dir / "never.json")]), 2)
            self.assertFalse((self.dir / "never.json").exists())

    def test_copy_is_byte_identical(self):
        dest = self.dir / "public/municipal_scores.json"
        self.assertEqual(sync.main(["--source", str(self.source), "--status", str(self.status), "--dest", str(dest)]), 0)
        self.assertEqual(hashlib.sha256(dest.read_bytes()).hexdigest(), hashlib.sha256(self.source.read_bytes()).hexdigest())

    def test_an_excluded_region_cannot_return(self):
        bad = copy.deepcopy(self.feed)
        bad["cities"][-1]["city"] = "phoenix"
        with self.assertRaises(ValueError):
            sync.validate(self.write(bad))

    def prerelease(self):
        """An unreleased copy, whatever stage the real feed has reached (it is released once all 16 are accepted)."""
        f = copy.deepcopy(self.feed)
        f["status"]["greenery_ranking_ready"] = False
        for c in f["cities"]:
            for k in ["green_score", "green_rank"] + [f"{m}_percentile" for m in f["status"]["greenery_weights"]]:
                c["vegetation"][k] = None
        return f

    def test_scores_before_release_are_refused(self):
        clean = self.prerelease()
        self.assertFalse(sync.validate(self.write(clean))["ready"])
        bad = copy.deepcopy(clean)
        bad["cities"][0]["vegetation"]["green_score"] = 50.0
        with self.assertRaises(ValueError):
            sync.validate(self.write(bad))

    def test_contract_and_catalog_must_match(self):
        bad = copy.deepcopy(self.feed)
        bad["contract_sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "contract"):
            sync.validate(self.write(bad))
        catalog = sync.site_catalog()
        catalog["boston"] = 10
        with self.assertRaisesRegex(ValueError, "national ranks"):
            sync.validate(self.source, catalog=catalog)


if __name__ == "__main__":
    unittest.main()

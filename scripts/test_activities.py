import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

GROUPS = {"sleep", "body", "food", "sex", "screen", "transport", "vital", "planet"}
DEMOGRAPHICS = {"all", "adults15plus", "male15plus", "female15plus"}
EXPECTED_KEYS = {
    "id",
    "label",
    "group",
    "scope",
    "kind",
    "displayMode",
    "estimationType",
    "confidence",
    "exploratory",
    "uncertaintyRange",
    "weekendScale",
    "covariate",
    "headline",
    "nPerDay",
    "demographic",
    "maxOf",
    "ratePrimary",
    "explanation",
    "durationSec",
    "unit",
    "sources",
    "formula",
    "estimate",
}


class TestActivities(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(ROOT / "public" / "data" / "activities.json", encoding="utf-8") as f:
            cls.activities = json.load(f)

    def test_schema(self):
        self.assertGreaterEqual(len(self.activities), 45)
        for a in self.activities:
            self.assertEqual(set(a), EXPECTED_KEYS, f"Key mismatch for {a.get('id')}")
            self.assertIn(a["group"], GROUPS)
            self.assertIn(a["scope"], {"regional", "global"})
            self.assertIn(a["kind"], {"event", "state", "observation"})
            self.assertIn(a["displayMode"], {"stock", "rate", "rate-only", "observation"})
            self.assertIn(a["estimationType"], {"modelled", "extrapolated", "observed"})
            self.assertIn(a["confidence"], {"A", "B", "C"})
            self.assertIsInstance(a["exploratory"], bool)
            self.assertEqual(len(a["uncertaintyRange"]), 2)
            self.assertLessEqual(a["uncertaintyRange"][0], 1.0)
            self.assertGreaterEqual(a["uncertaintyRange"][1], 1.0)
            self.assertIn(a["demographic"], DEMOGRAPHICS)
            self.assertGreater(a["nPerDay"], 0)
            self.assertGreater(a["durationSec"], 0)
            self.assertTrue(a["formula"])
            self.assertGreater(len(a["explanation"]), 40)
            self.assertGreaterEqual(len(a["sources"]), 1)
            for s in a["sources"]:
                self.assertIn("title", s)
                self.assertIn("year", s)
                self.assertTrue(s["url"].startswith("https://"))

    def test_unique_ids(self):
        ids = [a["id"] for a in self.activities]
        self.assertEqual(len(ids), len(set(ids)))

    def test_state_counters_use_whole_day(self):
        for a in self.activities:
            if a["kind"] == "state":
                self.assertEqual(a["durationSec"], 86400)

    def test_recalibrated_assumptions(self):
        by_id = {a["id"]: a for a in self.activities}
        self.assertLessEqual(by_id["online"]["nPerDay"], 7.0)
        self.assertEqual(by_id["online"]["covariate"], "internet")
        self.assertEqual(by_id["working"]["covariate"], "employment")
        self.assertEqual(by_id["born"]["covariate"], "cbr")
        self.assertEqual(by_id["died"]["covariate"], "cdr")
        self.assertGreater(by_id["male-ejaculation"]["nPerDay"], by_id["sex"]["nPerDay"])
        self.assertGreaterEqual(by_id["sex"]["durationSec"], 900)
        self.assertEqual(by_id["breathing"]["displayMode"], "rate-only")
        self.assertEqual(by_id["heartbeat"]["displayMode"], "rate-only")
        self.assertEqual(by_id["blinking"]["displayMode"], "rate-only")
        self.assertEqual(by_id["swallowing"]["displayMode"], "rate-only")
        self.assertEqual(by_id["flying"]["maxOf"], "__pop__")
        self.assertEqual(by_id["on-toilet"]["maxOf"], "__pop__")
        self.assertLess(by_id["crying"]["nPerDay"], 0.5)

    def test_new_measures_present(self):
        ids = {a["id"] for a in self.activities}
        for aid in ("in-daylight", "atmospheric-co2", "co2-emissions", "lightning", "in-school", "drinking-tea"):
            self.assertIn(aid, ids)

    def test_sex_counters_scoped_to_adults(self):
        by_id = {a["id"]: a for a in self.activities}
        self.assertEqual(by_id["sex"]["demographic"], "adults15plus")
        self.assertEqual(by_id["male-ejaculation"]["demographic"], "male15plus")
        self.assertEqual(by_id["female-orgasm"]["demographic"], "female15plus")

    def test_all_groups_covered(self):
        self.assertEqual({a["group"] for a in self.activities}, GROUPS)


if __name__ == "__main__":
    unittest.main()

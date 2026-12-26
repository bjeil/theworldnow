import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestCurves(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(ROOT / "public" / "data" / "curves.json", encoding="utf-8") as f:
            cls.curves = json.load(f)
        with open(ROOT / "public" / "data" / "curves_meta.json", encoding="utf-8") as f:
            cls.curves_meta = json.load(f)
        with open(ROOT / "public" / "data" / "activities.json", encoding="utf-8") as f:
            cls.activities = json.load(f)
        with open(ROOT / "test" / "fixtures" / "curves.sample.json", encoding="utf-8") as f:
            cls.fixture = json.load(f)

    def test_every_activity_has_default_curve(self):
        ids = {a["id"] for a in self.activities}
        self.assertEqual(set(self.curves), ids)
        for aid, entry in self.curves.items():
            self.assertIn("_default", entry, f"Missing _default for {aid}")
            for day in ("weekday", "weekend"):
                c = entry["_default"][day]
                self.assertEqual(len(c), 24)
                self.assertTrue(all(v >= 0 for v in c))
                self.assertAlmostEqual(sum(c), 24.0, places=2)

    def test_sleep_curve_calibrated_without_clipping(self):
        wd = self.curves["sleeping"]["_default"]["weekday"]
        # At 8.1 h/day sleep, cap is 24/8.1 = 2.963 -> peak should stay below cap (~90% asleep)
        self.assertLess(max(wd), 2.9)
        self.assertGreater(max(wd), 2.4)
        self.assertGreater(min(wd), 0.05)

    def test_country_overrides_and_meta(self):
        calibrated = self.curves_meta["calibratedCountries"]
        self.assertGreaterEqual(len(calibrated), 20)
        for iso3 in ("USA", "NOR", "ESP", "JPN", "CHN", "IND"):
            self.assertIn(iso3, calibrated)
            self.assertIn(iso3, self.curves["sleeping"])
            self.assertIn(iso3, self.curves["eating"])
        # Spain dinner peaks later than Norway dinner
        self.assertGreater(
            self.curves["eating"]["ESP"]["weekday"][21],
            self.curves["eating"]["NOR"]["weekday"][21],
        )

    def test_fixture_has_country_overrides(self):
        sleeping = self.fixture["sleeping"]
        self.assertIn("_default", sleeping)
        self.assertIn("USA", sleeping)
        self.assertIn("NOR", sleeping)
        for iso3 in ("USA", "NOR"):
            self.assertEqual(len(sleeping[iso3]["weekday"]), 24)
            self.assertAlmostEqual(sum(sleeping[iso3]["weekend"]), 24.0, places=2)


if __name__ == "__main__":
    unittest.main()

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "test" / "fixtures"


class TestRegionsCleaned(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(ROOT / "public" / "data" / "regions.json", encoding="utf-8") as f:
            cls.regions = json.load(f)
        with open(ROOT / "public" / "data" / "meta.json", encoding="utf-8") as f:
            cls.meta = json.load(f)
        with open(FIXTURES / "regions.sample.json", encoding="utf-8") as f:
            cls.sample = json.load(f)
        with open(FIXTURES / "meta.json", encoding="utf-8") as f:
            cls.sample_meta = json.load(f)

    def test_schema_and_types(self):
        for ds in (self.regions, self.sample):
            self.assertGreater(len(ds), 0)
            for r in ds:
                self.assertEqual(
                    set(r),
                    {"iso3", "name", "tzid", "pop", "popM15plus", "popF15plus", "lon", "lat"},
                )
                self.assertRegex(r["iso3"], r"^[A-Z]{3}$")
                self.assertIsInstance(r["name"], str)
                self.assertIsInstance(r["tzid"], str)
                self.assertGreater(len(r["tzid"]), 0)
                for k in ("pop", "popM15plus", "popF15plus"):
                    self.assertIsInstance(r[k], int)
                    self.assertGreaterEqual(r[k], 0)
                self.assertLessEqual(r["popM15plus"] + r["popF15plus"], r["pop"])
                self.assertGreaterEqual(r["lon"], -180.0)
                self.assertLessEqual(r["lon"], 180.0)
                self.assertGreaterEqual(r["lat"], -90.0)
                self.assertLessEqual(r["lat"], 90.0)

    def test_regions_unique(self):
        for ds in (self.regions, self.sample):
            keys = [(r["iso3"], r["tzid"]) for r in ds]
            self.assertEqual(len(keys), len(set(keys)))

    def test_no_missing_adult_populations(self):
        missing = [r for r in self.regions if r["pop"] > 0 and (r["popM15plus"] + r["popF15plus"]) == 0]
        self.assertEqual(missing, [], f"Populated regions missing 15+ adult data: {missing}")

    def test_border_slivers_cleaned(self):
        by_iso = {}
        for r in self.regions:
            by_iso.setdefault(r["iso3"], []).append(r["tzid"])
        self.assertEqual(by_iso["AFG"], ["Asia/Kabul"])
        self.assertEqual(sorted(by_iso["CHN"]), ["Asia/Shanghai", "Asia/Urumqi"])
        self.assertNotIn("America/Ciudad_Juarez", by_iso["USA"])
        self.assertNotIn("Europe/Oslo", by_iso["RUS"])
        # Legitimate small zones preserved
        self.assertIn("America/Adak", by_iso["USA"])
        self.assertIn("Pacific/Honolulu", by_iso["USA"])
        self.assertIn("Pacific/Chatham", by_iso["NZL"])
        self.assertIn("Arctic/Longyearbyen", by_iso["NOR"])

    def test_small_countries_and_all_240_present(self):
        isos = {r["iso3"] for r in self.regions}
        for small in ("SGP", "LUX", "MCO", "VAT", "MLT", "AND", "LIE", "SMR", "BRB", "VUT", "KOS", "SOL", "CYN"):
            self.assertIn(small, isos)
        self.assertEqual(len(isos), 240)

    def test_multi_timezone_country_present(self):
        by_country = {}
        for r in self.sample:
            by_country.setdefault(r["iso3"], set()).add(r["tzid"])
        self.assertIn("USA", by_country)
        self.assertGreater(len(by_country["USA"]), 5)

    def test_meta_provenance_matches_datasets(self):
        for meta, ds in ((self.meta, self.regions), (self.sample_meta, self.sample)):
            total = sum(r["pop"] for r in ds)
            self.assertEqual(meta["worldPopulation"], total)
            self.assertEqual(meta["regions"], len(ds))
            self.assertEqual(meta["countries"], len({r["iso3"] for r in ds}))
            self.assertIn("populationBaseline", meta)
            self.assertIn("countryPolygons", meta)
            self.assertIn("timezonePolygons", meta)
            self.assertIn("adultPopFallbacks", meta)
        self.assertFalse((ROOT / "public" / "data" / "bands.json").exists())


if __name__ == "__main__":
    unittest.main()

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestCountryRatesAndValidation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(ROOT / "public" / "data" / "regions.json", encoding="utf-8") as f:
            cls.regions = json.load(f)
        with open(ROOT / "public" / "data" / "country_rates.json", encoding="utf-8") as f:
            cls.rates = json.load(f)
        with open(ROOT / "public" / "data" / "indicators.json", encoding="utf-8") as f:
            cls.indicators = json.load(f)

    def test_country_rates_cover_all_regions(self):
        region_isos = {r["iso3"] for r in self.regions}
        rate_isos = set(self.rates["countries"].keys())
        self.assertEqual(region_isos, rate_isos)
        self.assertIn("source", self.rates["meta"])
        self.assertIn("license", self.rates["meta"])
        self.assertIn("generatedAt", self.rates["meta"])

    def test_country_differentiation_matches_real_world(self):
        c = self.rates["countries"]
        self.assertGreater(c["NGA"]["cbr"], c["JPN"]["cbr"] * 3)
        self.assertGreater(c["NOR"]["internetPct"], 90)
        self.assertGreater(c["NOR"]["internetPct"], c["TCD"]["internetPct"] * 3)
        self.assertGreater(c["JPN"]["cdr"], c["IND"]["cdr"])

    def test_pop_weighted_global_cbr_cdr_close_to_world_aggregate(self):
        pop_by_iso = {}
        for r in self.regions:
            pop_by_iso[r["iso3"]] = pop_by_iso.get(r["iso3"], 0) + r["pop"]
        total_pop = sum(pop_by_iso.values())
        w_cbr = sum(pop * self.rates["countries"][iso]["cbr"] for iso, pop in pop_by_iso.items()) / total_pop
        w_cdr = sum(pop * self.rates["countries"][iso]["cdr"] for iso, pop in pop_by_iso.items()) / total_pop
        self.assertAlmostEqual(w_cbr, self.rates["world"]["cbr"], delta=2.0)
        self.assertAlmostEqual(w_cdr, self.rates["world"]["cdr"], delta=1.5)

    def test_indicators_valid_and_sourced(self):
        ind = self.indicators["indicators"]
        self.assertIn("atmospheric-co2", ind)
        self.assertIn("co2-emissions", ind)
        self.assertIn("lightning", ind)
        co2 = ind["atmospheric-co2"]
        self.assertGreater(co2["value"], 400)
        self.assertLess(co2["value"], 500)
        self.assertEqual(co2["estimationType"], "observed")
        self.assertTrue(co2["url"].startswith("https://"))
        self.assertGreater(ind["co2-emissions"]["value"], 800)
        self.assertLess(ind["co2-emissions"]["value"], 2000)
        self.assertGreater(ind["lightning"]["value"], 20)
        self.assertLess(ind["lightning"]["value"], 100)

    def test_idempotency_helper_ignores_generated_at(self):
        import sys

        sys.path.insert(0, str(ROOT / "scripts"))
        from build_country_rates import payload_equal_ignoring_generated_at as cr_eq
        from build_indicators import payload_equal_ignoring_generated_at as ind_eq

        a = {"meta": {"generatedAt": "2026-01-01T00:00:00Z", "source": "x"}, "data": {"v": 1}}
        b = {"meta": {"generatedAt": "2026-02-01T00:00:00Z", "source": "x"}, "data": {"v": 1}}
        c = {"meta": {"generatedAt": "2026-02-01T00:00:00Z", "source": "x"}, "data": {"v": 2}}
        for eq in (cr_eq, ind_eq):
            self.assertTrue(eq(a, b))
            self.assertFalse(eq(a, c))


if __name__ == "__main__":
    unittest.main()

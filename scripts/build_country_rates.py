"""Fetch sourced country-specific rates from the World Bank WDI API (CC BY 4.0).

Outputs:
  - public/data/country_rates.json
  - test/fixtures/country_rates.sample.json (with --fixture)

Indicators (most recent non-empty value via mrnev=1):
  - SP.DYN.CBRT.IN: Crude birth rate per 1,000 people (UN WPP)
  - SP.DYN.CDRT.IN: Crude death rate per 1,000 people (UN WPP)
  - IT.NET.USER.ZS: Individuals using the Internet (% of population, ITU)
  - SL.EMP.TOTL.SP.ZS: Employment to population ratio, 15+ (% modeled ILO estimate)
  - SP.POP.0014.TO.ZS: Population ages 0-14 (% of total population, UN WPP)
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent

INDICATORS: dict[str, tuple[str, str]] = {
    "SP.DYN.CBRT.IN": ("cbr", "cbrYear"),
    "SP.DYN.CDRT.IN": ("cdr", "cdrYear"),
    "IT.NET.USER.ZS": ("internetPct", "internetYear"),
    "SL.EMP.TOTL.SP.ZS": ("employmentPct", "employmentYear"),
    "SP.POP.0014.TO.ZS": ("pop0to14Pct", "pop0to14Year"),
}

# Natural Earth ISO3 -> World Bank ISO3 alias or parent territory fallback.
# Recorded explicitly in output metadata as fallbackFrom when used.
ISO3_ALIASES: dict[str, str] = {
    "KOS": "XKX",
    "SOL": "SOM",
    "CYN": "CYP",
    "ALA": "FIN",
    "NFK": "AUS",
    "IOA": "AUS",
    "GGY": "GBR",
    "JEY": "GBR",
    "IMN": "GBR",
    "BLM": "FRA",
    "MAF": "FRA",
    "SPM": "FRA",
    "WLF": "FRA",
    "SHN": "GBR",
    "PCN": "GBR",
    "FLK": "GBR",
    "MSR": "GBR",
    "AIA": "GBR",
    "NIU": "NZL",
    "COK": "NZL",
    "VAT": "ITA",
    "MCO": "FRA",
    "AND": "ESP",
    "SMR": "ITA",
    "LIE": "CHE",
    "TWN": "CHN",
}

FIXTURE_COUNTRIES = ("USA", "NOR", "AUS", "RUS", "NGA", "JPN", "CHN")


def fetch_json(url: str, timeout: int = 45) -> Any:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "theworldnow-data-pipeline/1.0 (https://github.com/bjeil/theworldnow)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_indicator(indicator: str) -> dict[str, tuple[float, int]]:
    out: dict[str, tuple[float, int]] = {}
    page = 1
    while True:
        url = (
            f"https://api.worldbank.org/v2/country/all/indicator/{indicator}"
            f"?format=json&mrnev=1&per_page=500&page={page}"
        )
        payload = fetch_json(url)
        if not isinstance(payload, list) or len(payload) < 2 or not payload[1]:
            break
        header, rows = payload[0], payload[1]
        for row in rows:
            iso3 = (row.get("countryiso3code") or "").strip().upper()
            val = row.get("value")
            date_str = row.get("date")
            if not iso3 or val is None or not date_str:
                continue
            try:
                year = int(str(date_str)[:4])
                fval = float(val)
            except (TypeError, ValueError):
                continue
            out[iso3] = (fval, year)
        pages = int(header.get("pages", 1))
        if page >= pages:
            break
        page += 1
    return out


def fetch_world_defaults() -> dict[str, Any]:
    codes = ";".join(INDICATORS.keys())
    url = f"https://api.worldbank.org/v2/country/WLD/indicator/{codes}?source=2&format=json&mrnev=1&per_page=50"
    payload = fetch_json(url)
    world: dict[str, Any] = {}
    if isinstance(payload, list) and len(payload) >= 2 and payload[1]:
        for row in payload[1]:
            ind_id = (row.get("indicator") or {}).get("id")
            if ind_id in INDICATORS and row.get("value") is not None:
                val_key, year_key = INDICATORS[ind_id]
                world[val_key] = round(float(row["value"]), 3)
                world[year_key] = int(str(row["date"])[:4])
    return world


def build_payload(
    regions_isos: list[str],
    series: dict[str, dict[str, tuple[float, int]]],
    world: dict[str, Any],
) -> dict[str, Any]:
    countries: dict[str, dict[str, Any]] = {}
    for iso3 in sorted(set(regions_isos)):
        entry: dict[str, Any] = {}
        fallback_sources: list[str] = []
        alias = ISO3_ALIASES.get(iso3)
        for ind_id, (val_key, year_key) in INDICATORS.items():
            data = series[ind_id]
            if iso3 in data:
                val, yr = data[iso3]
                entry[val_key] = round(val, 3)
                entry[year_key] = yr
            elif alias and alias in data:
                val, yr = data[alias]
                entry[val_key] = round(val, 3)
                entry[year_key] = yr
                if alias not in fallback_sources:
                    fallback_sources.append(alias)
            elif val_key in world:
                entry[val_key] = world[val_key]
                entry[year_key] = world[year_key]
                if "WLD" not in fallback_sources:
                    fallback_sources.append("WLD")
        # Special explicit fallback if a territory used an alias like XKX missing a metric
        if fallback_sources:
            entry["fallbackFrom"] = fallback_sources[0]
            if len(fallback_sources) > 1:
                entry["fallbackSources"] = fallback_sources
        countries[iso3] = entry

    return {
        "meta": {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "source": "World Bank World Development Indicators (WDI) API v2",
            "license": "CC BY 4.0",
            "url": "https://data.worldbank.org/indicator/",
            "indicators": {
                "cbr": {
                    "code": "SP.DYN.CBRT.IN",
                    "label": "Birth rate, crude (per 1,000 people)",
                    "primarySource": "UN World Population Prospects",
                },
                "cdr": {
                    "code": "SP.DYN.CDRT.IN",
                    "label": "Death rate, crude (per 1,000 people)",
                    "primarySource": "UN World Population Prospects",
                },
                "internetPct": {
                    "code": "IT.NET.USER.ZS",
                    "label": "Individuals using the Internet (% of population)",
                    "primarySource": "ITU World Telecommunication/ICT Indicators",
                },
                "employmentPct": {
                    "code": "SL.EMP.TOTL.SP.ZS",
                    "label": "Employment to population ratio, 15+ (% modeled ILO estimate)",
                    "primarySource": "ILOSTAT",
                },
                "pop0to14Pct": {
                    "code": "SP.POP.0014.TO.ZS",
                    "label": "Population ages 0-14 (% of total population)",
                    "primarySource": "UN World Population Prospects",
                },
            },
            "aliases": ISO3_ALIASES,
            "note": (
                "Each country stores its latest non-empty observation (mrnev=1). "
                "Non-ISO or unmeasured territories fall back to the mapped alias/parent territory "
                "or World (WLD) aggregate, recorded in fallbackFrom. "
                "Note: Taiwan (TWN) is not separately reported in World Bank WDI and falls back to CHN."
            ),
        },
        "world": world,
        "countries": countries,
    }


def payload_equal_ignoring_generated_at(a: dict[str, Any], b: dict[str, Any]) -> bool:
    def strip(obj: dict[str, Any]) -> dict[str, Any]:
        out = dict(obj)
        if isinstance(out.get("meta"), dict):
            meta = dict(out["meta"])
            meta.pop("generatedAt", None)
            out["meta"] = meta
        return out

    return strip(a) == strip(b)


def write_json_if_changed(path: Path, payload: dict[str, Any], *, indent: int | None = None) -> bool:
    if path.exists():
        with open(path, encoding="utf-8") as f:
            existing = json.load(f)
        if payload_equal_ignoring_generated_at(existing, payload):
            return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        if indent is None:
            json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)
        else:
            json.dump(payload, f, indent=indent, ensure_ascii=False)
        f.write("\n")
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--regions", default=str(ROOT / "public" / "data" / "regions.json"))
    ap.add_argument("--out", default=str(ROOT / "public" / "data" / "country_rates.json"))
    ap.add_argument("--fixture", action="store_true", help="also write test/fixtures/country_rates.sample.json")
    args = ap.parse_args()

    with open(args.regions, encoding="utf-8") as f:
        regions = json.load(f)
    isos = sorted({r["iso3"] for r in regions})

    print("fetching World Bank WDI world aggregate...")
    world = fetch_world_defaults()
    series: dict[str, dict[str, tuple[float, int]]] = {}
    for ind_id in INDICATORS:
        print(f"fetching {ind_id}...")
        series[ind_id] = fetch_indicator(ind_id)
        print(f"  got {len(series[ind_id])} country records")

    # Sanity-check world values
    for ind_id, (val_key, year_key) in INDICATORS.items():
        if val_key not in world:
            wld = series[ind_id].get("WLD")
            if wld:
                world[val_key] = round(wld[0], 3)
                world[year_key] = wld[1]

    payload = build_payload(isos, series, world)
    out_path = Path(args.out)
    if write_json_if_changed(out_path, payload, indent=None):
        print(f"wrote {out_path} ({len(payload['countries'])} countries, {out_path.stat().st_size / 1e3:.1f} KB)")
    else:
        print(f"unchanged {out_path} (keeping existing generatedAt)")
    print(f"world defaults: {world}")

    if args.fixture:
        fixture_payload = build_payload(list(FIXTURE_COUNTRIES), series, world)
        fixture_path = ROOT / "test" / "fixtures" / "country_rates.sample.json"
        if write_json_if_changed(fixture_path, fixture_payload, indent=2):
            print(f"wrote {fixture_path} ({len(fixture_payload['countries'])} countries)")
        else:
            print(f"unchanged {fixture_path} (keeping existing generatedAt)")

    return 0


if __name__ == "__main__":
    sys.exit(main())

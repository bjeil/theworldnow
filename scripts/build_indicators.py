"""Fetch and build global Planet indicators (public/data/indicators.json).

Sources:
  - Atmospheric CO2 (observed): NOAA GML Mauna Loa monthly mean CO2 CSV (Public Domain)
  - Fossil CO2 emissions (extrapolated): Global Carbon Budget 2024 (CC BY 4.0)
  - Global lightning flashes (modelled): NASA LIS/OTD satellite climatology (Public Domain)
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
NOAA_MLO_URL = "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_mm_mlo.csv"


def fetch_noaa_mlo_latest(timeout: int = 30) -> dict[str, Any]:
    req = urllib.request.Request(
        NOAA_MLO_URL,
        headers={"User-Agent": "theworldnow-data-pipeline/1.0 (https://github.com/bjeil/theworldnow)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = resp.read().decode("utf-8")

    lines = [ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    reader = csv.DictReader(lines)
    latest: dict[str, str] | None = None
    for row in reader:
        try:
            avg = float(row["average"])
            if avg > 0:
                latest = row
        except (KeyError, TypeError, ValueError):
            continue
    if not latest:
        raise RuntimeError("No valid CO2 rows parsed from NOAA Mauna Loa CSV")

    year = int(latest["year"])
    month = int(latest["month"])
    avg_ppm = round(float(latest["average"]), 2)
    deseas_ppm = round(float(latest["deseasonalized"]), 2)
    return {
        "value": avg_ppm,
        "deseasonalized": deseas_ppm,
        "unit": "ppm",
        "observedDate": f"{year:04d}-{month:02d}",
        "estimationType": "observed",
        "source": "NOAA Global Monitoring Laboratory (Mauna Loa Observatory)",
        "url": "https://gml.noaa.gov/ccgg/trends/",
        "license": "Public Domain (US Government)",
        "note": (
            f"Monthly mean mole fraction of atmospheric CO2 at Mauna Loa ({year:04d}-{month:02d}); "
            f"deseasonalized trend: {deseas_ppm} ppm. Updates monthly."
        ),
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


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default=str(ROOT / "public" / "data" / "indicators.json"))
    ap.add_argument("--offline-fallback", action="store_true", help="keep existing atmospheric-co2 record if NOAA is unreachable")
    args = ap.parse_args()

    out_path = Path(args.out)
    existing: dict[str, Any] = {}
    if out_path.exists():
        with open(out_path, encoding="utf-8") as f:
            existing = json.load(f)

    try:
        print("fetching NOAA Mauna Loa monthly CO2...")
        co2_obs = fetch_noaa_mlo_latest()
        print(f"  latest Mauna Loa CO2: {co2_obs['value']} ppm ({co2_obs['observedDate']})")
    except Exception as exc:
        if args.offline_fallback and "indicators" in existing and "atmospheric-co2" in existing["indicators"]:
            print(f"  warning: fetch failed ({exc}), keeping existing atmospheric-co2 record")
            co2_obs = existing["indicators"]["atmospheric-co2"]
        else:
            raise

    payload = {
        "meta": {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "note": (
                "Global indicators that are not disaggregated by country or time zone. "
                "Observed values show their measurement period explicitly; extrapolated rates "
                "accumulate from 00:00 UTC."
            ),
        },
        "indicators": {
            "atmospheric-co2": co2_obs,
            "co2-emissions": {
                "value": 37.4e9 / (365.25 * 86400.0),
                "annualTotalTonnes": 37.4e9,
                "unit": "tonnes CO2",
                "observedDate": "2024",
                "estimationType": "extrapolated",
                "source": "Global Carbon Budget 2024 (Friedlingstein et al., ESSD)",
                "url": "https://globalcarbonbudget.org/",
                "license": "CC BY 4.0",
                "note": (
                    "2024 projected global fossil CO2 emissions of 37.4 GtCO2/year "
                    "(~1,185 tonnes CO2/second, excluding cement carbonation sink and land-use change). "
                    "Extrapolated uniformly from 00:00 UTC."
                ),
            },
            "lightning": {
                "value": 44.0,
                "unit": "flashes",
                "observedDate": "1995-2014 climatology",
                "estimationType": "modelled",
                "source": "NASA LIS/OTD Satellite Lightning Climatology (Christian et al. 2003; Cecil et al. 2014)",
                "url": "https://ghrc.nsstc.nasa.gov/lightning/",
                "license": "Public Domain (NASA)",
                "note": (
                    "Long-term mean global lightning flash rate (~44 flashes/second, ~1.4 billion/year) "
                    "measured from orbit by NASA Optical Transient Detector (OTD) and Lightning Imaging Sensor (LIS). "
                    "Actual instant rate varies strongly with time of day and season."
                ),
            },
        },
    }

    if existing and payload_equal_ignoring_generated_at(existing, payload):
        print(f"unchanged {out_path} (keeping existing generatedAt)")
        return 0

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"wrote {out_path} ({len(payload['indicators'])} indicators)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

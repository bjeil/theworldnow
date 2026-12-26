"""Generate public/data/curves.json and public/data/curves_meta.json.

Each curve has 24 hourly values normalized to sum to 24 (average 1.0), so that
rate = pop x nPerDay x f(localHour) / 86400 integrates to nPerDay over a local day.

Sleep curves are calibrated against published time-use survey shapes
(OECD Time Use, Eurostat HETUS, BLS ATUS, Japan STUL, China TUS):
  - ~90-92% asleep around 03:00-04:00 (normalized value ~2.70 < 24/8.1 = 2.96, avoiding artificial clipping)
  - ~3.5-4% asleep midday (normalized value ~0.11)
  - Smooth evening fall-asleep ramp (21:00-00:30) and morning wake ramp (05:30-09:00)

Country overrides reflect published regional schedule clusters; countries without
an explicit override fall back to "_default".
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent


def normalize(vals: list[float]) -> list[float]:
    total = sum(vals)
    return [round(v * 24.0 / total, 4) for v in vals]


def curve(peaks: list[tuple[float, float, float]], baseline: float = 0.15) -> list[float]:
    vals = []
    for h in range(24):
        v = baseline
        for center, width, height in peaks:
            d = min(abs(h - center), 24 - abs(h - center))
            v += height * math.exp(-((d / max(width, 0.5)) ** 2))
        vals.append(v)
    return normalize(vals)


def shifted(c: list[float], hours: float) -> list[float]:
    # Fractional circular shift via linear interpolation for smooth regional timing shifts
    out = []
    for h in range(24):
        src = (h - hours) % 24.0
        i0 = int(math.floor(src)) % 24
        i1 = (i0 + 1) % 24
        frac = src - math.floor(src)
        out.append(c[i0] * (1.0 - frac) + c[i1] * frac)
    return normalize(out)


FLAT = [1.0] * 24

# Empirical time-use-calibrated sleep profile (00:00 .. 23:00 local time).
# Designed so at nPerDay = 8.1 h, peak (~2.68) stays below 24/8.1 (2.96) -> ~90.5% asleep at 03:00, ~3.8% midday.
SLEEP_WEEKDAY_RAW = [
    2.25, 2.55, 2.66, 2.69, 2.67, 2.50,  # 00-05
    1.78, 0.86, 0.34, 0.18, 0.13, 0.11,  # 06-11
    0.12, 0.16, 0.18, 0.14, 0.12, 0.12,  # 12-17
    0.14, 0.19, 0.32, 0.68, 1.32, 1.95,  # 18-23
]
SLEEP_WEEKEND_RAW = [
    2.02, 2.40, 2.58, 2.65, 2.66, 2.58,  # 00-05
    2.20, 1.52, 0.78, 0.36, 0.20, 0.14,  # 06-11
    0.14, 0.18, 0.20, 0.16, 0.13, 0.12,  # 12-17
    0.14, 0.18, 0.28, 0.56, 1.08, 1.65,  # 18-23
]
NIGHT_WD = normalize(SLEEP_WEEKDAY_RAW)
NIGHT_WE = normalize(SLEEP_WEEKEND_RAW)

# Awake reference curve (actual awake is derived strictly as pop - sleeping).
AWAKE_WD = normalize([max(0.05, 24.0 / 8.1 - v) for v in NIGHT_WD])
AWAKE_WE = normalize([max(0.05, 24.0 / 8.1 - v) for v in NIGHT_WE])

MORNING = curve([(7.5, 2.0, 3.0), (12.5, 1.5, 1.2), (18.5, 2.0, 1.8)], baseline=0.25)
MEALS_WD = curve([(7.8, 1.1, 2.5), (12.5, 1.2, 3.0), (19.0, 1.5, 3.4)], baseline=0.18)
MEALS_WE = curve([(9.0, 1.3, 2.4), (13.3, 1.4, 3.0), (19.5, 1.6, 3.4)], baseline=0.18)
COOKING_WD = curve([(11.5, 1.2, 2.3), (17.8, 1.5, 3.6)], baseline=0.14)
COOKING_WE = curve([(11.8, 1.4, 2.1), (18.2, 1.7, 3.2)], baseline=0.18)
EVENING = curve([(21.0, 2.5, 3.0), (15.0, 3.0, 1.0)], baseline=0.35)
WORK_WD = curve([(10.0, 2.6, 3.2), (15.2, 2.4, 2.8)], baseline=0.06)
WORK_WE = curve([(12.5, 4.5, 1.3)], baseline=0.25)
SCHOOL_WD = curve([(9.5, 1.9, 3.6), (13.6, 1.7, 3.1)], baseline=0.01)
SCHOOL_WE = curve([(11.0, 3.0, 0.5)], baseline=0.15)
RUSH_WD = curve([(8.0, 1.2, 3.0), (17.5, 1.5, 3.4)], baseline=0.24)
RUSH_WE = curve([(12.5, 4.5, 1.2)], baseline=0.38)
DAY = curve([(14.0, 5.0, 1.5)], baseline=0.4)

BASE: dict[str, tuple[list[float], list[float]]] = {
    "sleeping": (NIGHT_WD, NIGHT_WE),
    "dreaming": (
        curve([(4.0, 2.2, 3.5)], baseline=0.02),
        curve([(5.0, 2.4, 3.5)], baseline=0.02),
    ),
    "awake": (AWAKE_WD, AWAKE_WE),
    "waking-now": (
        curve([(7.0, 1.0, 4.0)], baseline=0.05),
        curve([(8.4, 1.2, 4.0)], baseline=0.05),
    ),
    "going-to-bed": (
        curve([(23.0, 1.0, 4.0)], baseline=0.05),
        curve([(23.9, 1.2, 4.0)], baseline=0.05),
    ),
    "on-toilet": (MORNING, shifted(MORNING, 0.7)),
    "peeing": (
        curve([(7.5, 2.4, 1.6), (13.0, 3.0, 1.0), (19.0, 3.0, 1.2)], baseline=0.45),
        curve([(8.8, 2.6, 1.4), (14.5, 3.5, 1.0), (20.5, 3.0, 1.0)], baseline=0.45),
    ),
    "pooping": (
        curve([(7.5, 1.5, 4.0)], baseline=0.1),
        curve([(9.0, 1.8, 3.5)], baseline=0.1),
    ),
    "showering": (
        curve([(7.5, 1.5, 4.0)], baseline=0.08),
        curve([(9.3, 2.0, 3.0)], baseline=0.08),
    ),
    "washing-hands": (MORNING, shifted(MORNING, 0.6)),
    "brushing-teeth": (
        curve([(7.5, 1.2, 4.0), (22.5, 1.2, 4.0)], baseline=0.05),
        curve([(8.5, 1.2, 3.5), (23.2, 1.2, 3.5)], baseline=0.05),
    ),
    "sneezing": (DAY, DAY),
    "coughing": (DAY, DAY),
    "yawning": (
        curve([(7.8, 1.8, 2.0), (14.8, 2.5, 2.2), (22.5, 1.5, 2.2)], baseline=0.2),
        curve([(9.2, 2.2, 2.0), (15.8, 3.0, 2.0), (23.2, 1.5, 2.0)], baseline=0.2),
    ),
    "swallowing": (DAY, DAY),
    "farting": (MORNING, shifted(MORNING, 0.5)),
    "blinking": (AWAKE_WD, AWAKE_WE),
    "breathing": (FLAT, FLAT),
    "heartbeat": (FLAT, FLAT),
    "eating": (MEALS_WD, MEALS_WE),
    "taking-a-bite": (MEALS_WD, MEALS_WE),
    "sipping": (MEALS_WD, MEALS_WE),
    "drinking-coffee": (
        curve([(8.0, 1.2, 4.0), (10.5, 1.5, 2.0), (15.0, 1.5, 1.0)], baseline=0.08),
        curve([(9.5, 1.5, 3.5), (14.5, 2.0, 1.2)], baseline=0.10),
    ),
    "drinking-tea": (
        curve([(8.0, 1.5, 2.4), (15.5, 2.0, 2.6), (20.0, 1.5, 1.2)], baseline=0.15),
        curve([(9.5, 1.8, 2.2), (16.0, 2.2, 2.4), (20.5, 1.8, 1.2)], baseline=0.15),
    ),
    "cooking": (COOKING_WD, COOKING_WE),
    "sex": (EVENING, shifted(EVENING, 0.8)),
    "male-ejaculation": (EVENING, shifted(EVENING, 0.8)),
    "female-orgasm": (EVENING, shifted(EVENING, 0.8)),
    "kissing": (EVENING, shifted(EVENING, 0.8)),
    "hugging": (EVENING, shifted(EVENING, 0.8)),
    "online": (
        curve([(21.0, 2.5, 2.4), (13.5, 4.0, 1.2)], baseline=0.42),
        curve([(21.3, 2.9, 2.4), (14.8, 4.5, 1.4)], baseline=0.46),
    ),
    "scrolling-social": (EVENING, shifted(EVENING, 0.5)),
    "watching-video": (EVENING, shifted(EVENING, 0.8)),
    "googling": (
        curve([(10.5, 3.5, 1.3), (20.5, 2.8, 1.5)], baseline=0.42),
        curve([(14.0, 4.5, 1.3), (21.0, 2.8, 1.4)], baseline=0.45),
    ),
    "gaming": (EVENING, shifted(EVENING, 0.7)),
    "driving": (RUSH_WD, RUSH_WE),
    "public-transport": (RUSH_WD, RUSH_WE),
    "flying": (DAY, DAY),
    "working": (WORK_WD, WORK_WE),
    "in-school": (SCHOOL_WD, SCHOOL_WE),
    "born": (FLAT, FLAT),
    "died": (FLAT, FLAT),
    "crying": (
        curve([(9.0, 3.0, 1.5), (20.0, 2.5, 2.0)], baseline=0.3),
        curve([(10.0, 4.0, 1.5), (20.5, 3.0, 2.0)], baseline=0.3),
    ),
    "laughing": (EVENING, shifted(EVENING, 0.5)),
    # Solar-computed dynamically in model.ts; flat placeholder keeps schema uniform
    "in-daylight": (FLAT, FLAT),
    # Global scope indicators
    "atmospheric-co2": (FLAT, FLAT),
    "co2-emissions": (FLAT, FLAT),
    "lightning": (FLAT, FLAT),
}

# Regional schedule cluster overrides derived from OECD Time Use, HETUS, ATUS, Japan STUL, China TUS summaries.
CLUSTERS: dict[str, dict[str, Any]] = {
    "southern_europe_latam_late": {
        "label": "Southern Europe & late-dinner cluster (HETUS / OECD summary timing)",
        "countries": ["ESP", "PRT", "ITA", "GRC", "ARG"],
        "sleepShift": 1.0,
        "mealPeaksWd": [(8.2, 1.1, 2.0), (14.0, 1.3, 3.2), (21.2, 1.5, 3.8)],
        "mealPeaksWe": [(9.5, 1.3, 2.0), (14.5, 1.5, 3.4), (21.5, 1.6, 3.8)],
        "workPeaksWd": [(10.2, 2.3, 3.0), (16.5, 2.5, 2.7)],
        "onlineShift": 0.9,
        "cookShift": 1.6,
    },
    "nordic": {
        "label": "Nordic cluster (HETUS / Statistics Norway / OECD summary timing)",
        "countries": ["NOR", "SWE", "DNK", "FIN", "ISL"],
        "sleepShift": -0.25,
        "mealPeaksWd": [(7.3, 1.0, 2.4), (11.8, 1.1, 2.8), (17.2, 1.4, 3.6)],
        "mealPeaksWe": [(8.8, 1.3, 2.3), (12.8, 1.3, 2.7), (18.0, 1.6, 3.5)],
        "workPeaksWd": [(9.5, 2.5, 3.4), (14.3, 2.2, 2.7)],
        "onlineShift": -0.4,
        "cookShift": -1.1,
    },
    "west_central_europe": {
        "label": "Western & Central Europe (HETUS / OECD summary timing)",
        "countries": ["FRA", "BEL", "DEU", "GBR", "IRL", "NLD", "CHE", "AUT", "POL", "CZE"],
        "sleepShift": 0.1,
        "mealPeaksWd": [(7.6, 1.1, 2.3), (12.6, 1.1, 3.0), (19.0, 1.5, 3.5)],
        "mealPeaksWe": [(9.0, 1.3, 2.2), (13.2, 1.4, 3.0), (19.5, 1.6, 3.5)],
        "workPeaksWd": [(9.8, 2.5, 3.2), (15.0, 2.3, 2.8)],
        "onlineShift": 0.0,
        "cookShift": 0.0,
    },
    "north_america": {
        "label": "North America (BLS ATUS / StatCan summary timing)",
        "countries": ["USA", "CAN"],
        "sleepShift": -0.35,
        "mealPeaksWd": [(7.5, 1.2, 2.2), (12.3, 1.1, 2.8), (18.2, 1.5, 3.5)],
        "mealPeaksWe": [(9.2, 1.4, 2.3), (13.0, 1.5, 2.6), (18.6, 1.6, 3.4)],
        "workPeaksWd": [(9.8, 2.5, 3.2), (14.8, 2.3, 2.9)],
        "onlineShift": -0.2,
        "cookShift": -0.5,
    },
    "east_asia_jp_kr": {
        "label": "Japan & South Korea (STUL / KOSTAT summary timing)",
        "countries": ["JPN", "KOR"],
        "sleepShift": 0.35,
        "mealPeaksWd": [(7.2, 0.9, 2.4), (12.3, 0.9, 3.4), (19.2, 1.4, 3.6)],
        "mealPeaksWe": [(8.6, 1.2, 2.2), (12.8, 1.3, 3.1), (19.2, 1.5, 3.5)],
        "workPeaksWd": [(10.3, 2.5, 3.2), (16.2, 2.8, 3.0)],
        "onlineShift": 0.5,
        "cookShift": 0.3,
    },
    "china": {
        "label": "China (National Time Use Survey summary timing)",
        "countries": ["CHN"],
        "sleepShift": -0.4,
        "mealPeaksWd": [(7.3, 1.0, 2.6), (12.1, 1.0, 3.6), (18.4, 1.2, 3.5)],
        "mealPeaksWe": [(8.4, 1.2, 2.4), (12.5, 1.2, 3.3), (18.6, 1.4, 3.4)],
        "workPeaksWd": [(9.8, 2.2, 3.4), (15.4, 2.4, 3.0)],
        "onlineShift": -0.1,
        "cookShift": -0.4,
    },
    "india": {
        "label": "India (NSO Time Use Survey summary timing)",
        "countries": ["IND"],
        "sleepShift": -0.2,
        "mealPeaksWd": [(8.2, 1.2, 2.3), (13.3, 1.2, 3.1), (20.4, 1.4, 3.5)],
        "mealPeaksWe": [(9.0, 1.3, 2.2), (13.6, 1.4, 3.1), (20.6, 1.5, 3.5)],
        "workPeaksWd": [(10.5, 2.4, 3.1), (15.8, 2.5, 2.8)],
        "onlineShift": 0.3,
        "cookShift": 0.8,
    },
}


def build_curves(activities: list[dict[str, Any]], only_isos: set[str] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    curves: dict[str, dict[str, Any]] = {}
    for a in activities:
        wd, we = BASE[a["id"]]
        curves[a["id"]] = {"_default": {"weekday": wd, "weekend": we}}

    country_meta: dict[str, str] = {}
    for cluster_id, cfg in CLUSTERS.items():
        for iso3 in cfg["countries"]:
            if only_isos is not None and iso3 not in only_isos:
                continue
            country_meta[iso3] = cfg["label"]
            curves["sleeping"][iso3] = {
                "weekday": shifted(NIGHT_WD, cfg["sleepShift"]),
                "weekend": shifted(NIGHT_WE, cfg["sleepShift"]),
            }
            curves["eating"][iso3] = {
                "weekday": curve(cfg["mealPeaksWd"], baseline=0.16),
                "weekend": curve(cfg["mealPeaksWe"], baseline=0.16),
            }
            curves["cooking"][iso3] = {
                "weekday": shifted(COOKING_WD, cfg["cookShift"]),
                "weekend": shifted(COOKING_WE, cfg["cookShift"]),
            }
            curves["working"][iso3] = {
                "weekday": curve(cfg["workPeaksWd"], baseline=0.06),
                "weekend": WORK_WE,
            }
            curves["online"][iso3] = {
                "weekday": shifted(BASE["online"][0], cfg["onlineShift"]),
                "weekend": shifted(BASE["online"][1], cfg["onlineShift"]),
            }
            curves["in-school"][iso3] = {
                "weekday": shifted(SCHOOL_WD, cfg["sleepShift"] * 0.4),
                "weekend": SCHOOL_WE,
            }

    meta = {
        "note": (
            "Curves are 24-point normalized weekday/weekend hourly profiles (sum = 24). "
            "Sleep profiles are calibrated to published time-use survey shapes (~90% asleep at night, ~4% midday). "
            "Cluster overrides approximate regional meal/work/sleep schedules from published OECD/HETUS/ATUS/STUL/NSO summaries; "
            "remaining countries fall back to _default."
        ),
        "defaultFallback": "_default",
        "calibratedCountries": dict(sorted(country_meta.items())),
        "calibratedActivities": ["sleeping", "eating", "cooking", "working", "online", "in-school"],
    }
    return curves, meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--fixture", action="store_true", help="write curves.sample.json to test/fixtures")
    ap.add_argument("--countries", default="USA,NOR,AUS,RUS,NGA,JPN,CHN", help="ISO3 list for the fixture")
    args = ap.parse_args()

    with open(ROOT / "public" / "data" / "activities.json", encoding="utf-8") as f:
        activities = json.load(f)

    if args.fixture:
        isos = {c.strip().upper() for c in args.countries.split(",") if c.strip()}
        curves, _ = build_curves(activities, only_isos=isos)
        dest = ROOT / "test" / "fixtures" / "curves.sample.json"
        dest.parent.mkdir(parents=True, exist_ok=True)
        with open(dest, "w", encoding="utf-8") as f:
            json.dump(curves, f, separators=(",", ":"))
            f.write("\n")
        print(f"wrote {dest} ({len(curves)} activities, {dest.stat().st_size / 1e3:.1f} KB)")
    else:
        curves, meta = build_curves(activities, only_isos=None)
        dest = ROOT / "public" / "data" / "curves.json"
        meta_dest = ROOT / "public" / "data" / "curves_meta.json"
        with open(dest, "w", encoding="utf-8") as f:
            json.dump(curves, f, separators=(",", ":"))
            f.write("\n")
        with open(meta_dest, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2, ensure_ascii=False)
            f.write("\n")
        print(f"wrote {dest} ({len(curves)} activities, {len(meta['calibratedCountries'])} countries calibrated, {dest.stat().st_size / 1e3:.1f} KB)")


if __name__ == "__main__":
    main()

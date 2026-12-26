"""Clean boundary-mismatch timezone slivers and fill missing 15+ adult populations in regions.json.

Uses the system IANA tzdb tables (/usr/share/zoneinfo/zone.tab and zone1970.tab)
to distinguish legitimate country timezones from Natural Earth / timezone-boundary-builder
border slivers, preserving all legitimate small regions (e.g., America/Adak,
Australia/Lord_Howe, Pacific/Chatham, microstates) and exact total population.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent

# Complete ISO 3166-1 alpha-2 -> alpha-3 mapping for codes appearing in IANA zone*.tab.
A2_TO_A3: dict[str, str] = {
    "AD": "AND", "AE": "ARE", "AF": "AFG", "AG": "ATG", "AI": "AIA", "AL": "ALB",
    "AM": "ARM", "AO": "AGO", "AQ": "ATA", "AR": "ARG", "AS": "ASM", "AT": "AUT",
    "AU": "AUS", "AW": "ABW", "AX": "ALA", "AZ": "AZE", "BA": "BIH", "BB": "BRB",
    "BD": "BGD", "BE": "BEL", "BF": "BFA", "BG": "BGR", "BH": "BHR", "BI": "BDI",
    "BJ": "BEN", "BL": "BLM", "BM": "BMU", "BN": "BRN", "BO": "BOL", "BQ": "BES",
    "BR": "BRA", "BS": "BHS", "BT": "BTN", "BW": "BWA", "BY": "BLR", "BZ": "BLZ",
    "CA": "CAN", "CC": "CCK", "CD": "COD", "CF": "CAF", "CG": "COG", "CH": "CHE",
    "CI": "CIV", "CK": "COK", "CL": "CHL", "CM": "CMR", "CN": "CHN", "CO": "COL",
    "CR": "CRI", "CU": "CUB", "CV": "CPV", "CW": "CUW", "CX": "CXR", "CY": "CYP",
    "CZ": "CZE", "DE": "DEU", "DJ": "DJI", "DK": "DNK", "DM": "DMA", "DO": "DOM",
    "DZ": "DZA", "EC": "ECU", "EE": "EST", "EG": "EGY", "EH": "ESH", "ER": "ERI",
    "ES": "ESP", "ET": "ETH", "FI": "FIN", "FJ": "FJI", "FK": "FLK", "FM": "FSM",
    "FO": "FRO", "FR": "FRA", "GA": "GAB", "GB": "GBR", "GD": "GRD", "GE": "GEO",
    "GF": "GUF", "GG": "GGY", "GH": "GHA", "GI": "GIB", "GL": "GRL", "GM": "GMB",
    "GN": "GIN", "GP": "GLP", "GQ": "GNQ", "GR": "GRC", "GS": "SGS", "GT": "GTM",
    "GU": "GUM", "GW": "GNB", "GY": "GUY", "HK": "HKG", "HN": "HND", "HR": "HRV",
    "HT": "HTI", "HU": "HUN", "ID": "IDN", "IE": "IRL", "IL": "ISR", "IM": "IMN",
    "IN": "IND", "IO": "IOT", "IQ": "IRQ", "IR": "IRN", "IS": "ISL", "IT": "ITA",
    "JE": "JEY", "JM": "JAM", "JO": "JOR", "JP": "JPN", "KE": "KEN", "KG": "KGZ",
    "KH": "KHM", "KI": "KIR", "KM": "COM", "KN": "KNA", "KP": "PRK", "KR": "KOR",
    "KW": "KWT", "KY": "CYM", "KZ": "KAZ", "LA": "LAO", "LB": "LBN", "LC": "LCA",
    "LI": "LIE", "LK": "LKA", "LR": "LBR", "LS": "LSO", "LT": "LTU", "LU": "LUX",
    "LV": "LVA", "LY": "LBY", "MA": "MAR", "MC": "MCO", "MD": "MDA", "ME": "MNE",
    "MF": "MAF", "MG": "MDG", "MH": "MHL", "MK": "MKD", "ML": "MLI", "MM": "MMR",
    "MN": "MNG", "MO": "MAC", "MP": "MNP", "MQ": "MTQ", "MR": "MRT", "MS": "MSR",
    "MT": "MLT", "MU": "MUS", "MV": "MDV", "MW": "MWI", "MX": "MEX", "MY": "MYS",
    "MZ": "MOZ", "NA": "NAM", "NC": "NCL", "NE": "NER", "NF": "NFK", "NG": "NGA",
    "NI": "NIC", "NL": "NLD", "NO": "NOR", "NP": "NPL", "NR": "NRU", "NU": "NIU",
    "NZ": "NZL", "OM": "OMN", "PA": "PAN", "PE": "PER", "PF": "PYF", "PG": "PNG",
    "PH": "PHL", "PK": "PAK", "PL": "POL", "PM": "SPM", "PN": "PCN", "PR": "PRI",
    "PS": "PSE", "PT": "PRT", "PW": "PLW", "PY": "PRY", "QA": "QAT", "RE": "REU",
    "RO": "ROU", "RS": "SRB", "RU": "RUS", "RW": "RWA", "SA": "SAU", "SB": "SLB",
    "SC": "SYC", "SD": "SDN", "SE": "SWE", "SG": "SGP", "SH": "SHN", "SI": "SVN",
    "SJ": "SJM", "SK": "SVK", "SL": "SLE", "SM": "SMR", "SN": "SEN", "SO": "SOM",
    "SR": "SUR", "SS": "SSD", "ST": "STP", "SV": "SLV", "SX": "SXM", "SY": "SYR",
    "SZ": "SWZ", "TC": "TCA", "TD": "TCD", "TF": "ATF", "TG": "TGO", "TH": "THA",
    "TJ": "TJK", "TK": "TKL", "TL": "TLS", "TM": "TKM", "TN": "TUN", "TO": "TON",
    "TR": "TUR", "TT": "TTO", "TV": "TUV", "TW": "TWN", "TZ": "TZA", "UA": "UKR",
    "UG": "UGA", "UM": "UMI", "US": "USA", "UY": "URY", "UZ": "UZB", "VA": "VAT",
    "VC": "VCT", "VE": "VEN", "VG": "VGB", "VI": "VIR", "VN": "VNM", "VU": "VUT",
    "WF": "WLF", "WS": "WSM", "YE": "YEM", "YT": "MYT", "ZA": "ZAF", "ZM": "ZMB",
    "ZW": "ZWE",
}

# Explicit valid timezones for Natural Earth territories absent from ISO 3166 / zone.tab.
EXTRA_VALID_TZS: dict[str, set[str]] = {
    "KOS": {"Europe/Belgrade"},
    "SOL": {"Africa/Mogadishu"},
    "CYN": {"Asia/Nicosia", "Asia/Famagusta"},
    "KAS": {"Asia/Kolkata"},
    "ALA": {"Europe/Mariehamn"},
    "IOA": {"Indian/Christmas", "Indian/Cocos"},
    "NFK": {"Pacific/Norfolk"},
    "CHN": {"Asia/Shanghai", "Asia/Urumqi"},
    "NOR": {"Europe/Oslo", "Arctic/Longyearbyen"},
    "FRA": {"Europe/Paris", "America/Cayenne", "America/Guadeloupe", "America/Martinique", "Indian/Reunion", "Indian/Mayotte", "America/St_Barthelemy", "America/Marigot", "America/Miquelon", "Pacific/Tahiti", "Pacific/Marquesas", "Pacific/Gambier", "Pacific/Noumea", "Pacific/Wallis", "Indian/Kerguelen"},
    "NLD": {"Europe/Amsterdam", "America/Kralendijk"},
    "DNK": {"Europe/Copenhagen"},
    "GBR": {"Europe/London"},
}

# Parent/proxy ISO3 for missing UN WPP 15+ adult population data.
ADULT_FALLBACK_SOURCE: dict[str, str] = {
    "KOS": "SRB",  # refined using World Bank XKX SP.POP.0014.TO.ZS when available
    "SOL": "SOM",
    "CYN": "CYP",
    "ALA": "FIN",
    "NFK": "AUS",
    "IOA": "AUS",
}


def load_valid_tzs_by_iso3() -> dict[str, set[str]]:
    valid: dict[str, set[str]] = defaultdict(set)
    for path_str in ("/usr/share/zoneinfo/zone.tab", "/usr/share/zoneinfo/zone1970.tab"):
        p = Path(path_str)
        if not p.exists():
            continue
        with open(p, encoding="utf-8") as f:
            for line in f:
                if not line.strip() or line.startswith("#"):
                    continue
                parts = line.strip().split("\t")
                if len(parts) < 3:
                    continue
                ccs, _, tzid = parts[0], parts[1], parts[2]
                for cc in ccs.split(","):
                    iso3 = A2_TO_A3.get(cc.strip().upper())
                    if iso3:
                        valid[iso3].add(tzid.strip())
    for iso3, tzs in EXTRA_VALID_TZS.items():
        valid[iso3].update(tzs)
    return dict(valid)


def _dist_sq(a: dict[str, Any], b: dict[str, Any]) -> float:
    dlon = a["lon"] - b["lon"]
    if dlon > 180:
        dlon -= 360
    elif dlon < -180:
        dlon += 360
    dlat = a["lat"] - b["lat"]
    return dlon * dlon + dlat * dlat


def clean_regions(
    regions: list[dict[str, Any]],
    country_rates: dict[str, Any] | None = None,
    valid_tzs: dict[str, set[str]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if valid_tzs is None:
        valid_tzs = load_valid_tzs_by_iso3()

    by_iso: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in regions:
        by_iso[r["iso3"]].append(dict(r))

    cleaned: list[dict[str, Any]] = []
    slivers_merged = 0
    slivers_dropped_zero = 0

    for iso3 in sorted(by_iso.keys()):
        group = by_iso[iso3]
        allowed = valid_tzs.get(iso3, set())
        keepers = [r for r in group if r["tzid"] in allowed]
        slivers = [r for r in group if r["tzid"] not in allowed]

        if not keepers:
            # Always preserve at least one region for every country.
            best = max(group, key=lambda r: (r["pop"], r["tzid"]))
            keepers = [best]
            slivers = [r for r in group if r is not best]

        # If a keeper has pop == 0 but populated keepers exist, drop only zero-pop slivers
        has_populated_keeper = any(k["pop"] > 0 for k in keepers)
        for s in slivers:
            if s["pop"] == 0 and has_populated_keeper:
                slivers_dropped_zero += 1
                continue
            target = min(keepers, key=lambda k: _dist_sq(s, k)) if len(keepers) > 1 else keepers[0]
            old_pop = target["pop"]
            new_pop = old_pop + s["pop"]
            if new_pop > 0:
                target["lon"] = round((target["lon"] * old_pop + s["lon"] * s["pop"]) / new_pop, 4)
                target["lat"] = round((target["lat"] * old_pop + s["lat"] * s["pop"]) / new_pop, 4)
            target["pop"] = new_pop
            target["popM15plus"] += s["popM15plus"]
            target["popF15plus"] += s["popF15plus"]
            slivers_merged += 1

        # Remove zero-pop duplicate keepers only if other populated keepers remain for the country
        populated = [k for k in keepers if k["pop"] > 0]
        if populated:
            # Keep zero-pop legitimate timezones out only if they truly hold zero people
            dropped = len(keepers) - len(populated)
            slivers_dropped_zero += dropped
            keepers = populated

        cleaned.extend(sorted(keepers, key=lambda r: r["tzid"]))

    # Compute world & per-country 15+ adult ratios from already-populated regions
    world_m = sum(r["popM15plus"] for r in cleaned)
    world_f = sum(r["popF15plus"] for r in cleaned)
    world_p = sum(r["pop"] for r in cleaned if (r["popM15plus"] + r["popF15plus"]) > 0)
    world_m_share = world_m / world_p if world_p > 0 else 0.375
    world_f_share = world_f / world_p if world_p > 0 else 0.375

    country_ratios: dict[str, tuple[float, float]] = {}
    agg: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    for r in cleaned:
        agg[r["iso3"]][0] += r["pop"]
        agg[r["iso3"]][1] += r["popM15plus"]
        agg[r["iso3"]][2] += r["popF15plus"]
    for iso3, (p, m, f) in agg.items():
        if p > 0 and (m + f) > 0:
            country_ratios[iso3] = (m / p, f / p)

    cr_countries = (country_rates or {}).get("countries", {})
    fallbacks_applied: dict[str, str] = {}

    for r in cleaned:
        if r["pop"] <= 0:
            continue
        if r["popM15plus"] + r["popF15plus"] > 0:
            continue
        iso3 = r["iso3"]
        cr_entry = cr_countries.get(iso3)
        proxy = ADULT_FALLBACK_SOURCE.get(iso3)
        if cr_entry and "pop0to14Pct" in cr_entry and cr_entry.get("fallbackFrom") != "WLD":
            adult_share = max(0.0, min(1.0, 1.0 - float(cr_entry["pop0to14Pct"]) / 100.0))
            if proxy and proxy in country_ratios:
                pm, pf = country_ratios[proxy]
                tot = pm + pf
                m_frac = pm / tot if tot > 0 else 0.5
            else:
                tot = world_m_share + world_f_share
                m_frac = world_m_share / tot if tot > 0 else 0.5
            m = int(round(r["pop"] * adult_share * m_frac))
            f = int(round(r["pop"] * adult_share * (1.0 - m_frac)))
            source_label = f"World Bank WDI pop0to14Pct ({cr_entry.get('pop0to14Year')}) + {proxy or 'WLD'} sex split"
        elif proxy and proxy in country_ratios:
            m_share, f_share = country_ratios[proxy]
            m = int(round(r["pop"] * m_share))
            f = int(round(r["pop"] * f_share))
            source_label = f"UN WPP 15+ ratio from {proxy}"
        else:
            m = int(round(r["pop"] * world_m_share))
            f = int(round(r["pop"] * world_f_share))
            source_label = "World 15+ ratio fallback"

        # Guarantee non-zero adults for populated regions and cap at total pop
        if m + f > r["pop"]:
            over = m + f - r["pop"]
            if m >= over:
                m -= over
            else:
                f -= over - m
                m = 0
        if m + f == 0 and r["pop"] >= 2:
            m = r["pop"] // 2
            f = r["pop"] - m
        elif m + f == 0 and r["pop"] == 1:
            m = 1
            f = 0

        r["popM15plus"] = m
        r["popF15plus"] = f
        fallbacks_applied[iso3] = source_label

    # Double-check bounds and coordinates
    for r in cleaned:
        r["lon"] = round(max(-180.0, min(180.0, float(r["lon"]))), 4)
        r["lat"] = round(max(-90.0, min(90.0, float(r["lat"]))), 4)
        assert not math.isnan(r["lon"]) and not math.isnan(r["lat"])

    stats = {
        "inputRegions": len(regions),
        "outputRegions": len(cleaned),
        "countries": len({r["iso3"] for r in cleaned}),
        "worldPopulation": sum(r["pop"] for r in cleaned),
        "sliversMerged": slivers_merged,
        "sliversDroppedZero": slivers_dropped_zero,
        "adultPopFallbacks": dict(sorted(fallbacks_applied.items())),
    }
    return cleaned, stats


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--regions", default=str(ROOT / "public" / "data" / "regions.json"))
    ap.add_argument("--meta", default=str(ROOT / "public" / "data" / "meta.json"))
    ap.add_argument("--country-rates", default=str(ROOT / "public" / "data" / "country_rates.json"))
    ap.add_argument("--fixture", action="store_true", help="also clean test/fixtures/regions.sample.json and meta.json")
    args = ap.parse_args()

    country_rates = None
    cr_path = Path(args.country_rates)
    if cr_path.exists():
        with open(cr_path, encoding="utf-8") as f:
            country_rates = json.load(f)

    targets = [(Path(args.regions), Path(args.meta))]
    if args.fixture:
        targets.append((ROOT / "test" / "fixtures" / "regions.sample.json", ROOT / "test" / "fixtures" / "meta.json"))

    for reg_path, meta_path in targets:
        with open(reg_path, encoding="utf-8") as f:
            raw_regions = json.load(f)
        old_pop = sum(r["pop"] for r in raw_regions)
        old_countries = {r["iso3"] for r in raw_regions}

        cleaned, stats = clean_regions(raw_regions, country_rates=country_rates)
        new_pop = sum(r["pop"] for r in cleaned)
        new_countries = {r["iso3"] for r in cleaned}

        assert old_pop == new_pop, f"Population mismatch for {reg_path}: {old_pop} != {new_pop}"
        assert old_countries == new_countries, f"Countries mismatch: {old_countries ^ new_countries}"

        with open(reg_path, "w", encoding="utf-8") as f:
            json.dump(cleaned, f, separators=(",", ":"), ensure_ascii=False)
            f.write("\n")

        existing_meta: dict[str, Any] = {}
        if meta_path.exists():
            with open(meta_path, encoding="utf-8") as f:
                existing_meta = json.load(f)

        pop_year = existing_meta.get("populationYear", 2026)
        meta = {
            "populationYear": pop_year,
            "worldPopulation": new_pop,
            "regions": stats["outputRegions"],
            "countries": stats["countries"],
            "populationBaseline": (
                f"JRC GHSL E2020 (R2023A, 30ss) raster scaled per country to UN WPP 2024 Medium ({pop_year} projection)"
            ),
            "countryPolygons": "Natural Earth 50m (commit 9380cca)",
            "timezonePolygons": "timezone-boundary-builder 2024a filtered to IANA zone.tab/zone1970.tab",
            "sliversMerged": stats["sliversMerged"],
            "adultPopFallbacks": stats["adultPopFallbacks"],
        }
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, indent=2, ensure_ascii=False)
            f.write("\n")

        print(
            f"cleaned {reg_path.name}: {stats['inputRegions']} -> {stats['outputRegions']} regions "
            f"({stats['sliversMerged']} slivers merged, {stats['sliversDroppedZero']} zero-pop dropped, "
            f"{stats['countries']} countries, total pop {new_pop:,}, "
            f"{len(stats['adultPopFallbacks'])} adult fallbacks)"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())

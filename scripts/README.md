# Data build scripts

Reproducible pipeline generating the static JSON datasets in `public/data/` and `test/fixtures/`.

## Requirements

- Python 3.12+ (only `build_regions.py` requires `scripts/requirements.txt`; all other scripts use the Python standard library)

## Commands

```bash
python3 scripts/build_country_rates.py --fixture   # World Bank WDI rates -> country_rates.json
python3 scripts/build_indicators.py                # NOAA Mauna Loa CO2 + GCB + NASA lightning -> indicators.json
python3 scripts/clean_regions.py --fixture         # merge border slivers & fill 15+ adult gaps -> regions.json, meta.json
python3 scripts/build_activities.py                # audited counter catalog -> activities.json
python3 scripts/build_curves.py                    # survey-calibrated daily curves -> curves.json, curves_meta.json
python3 scripts/build_curves.py --fixture          # fixture curves -> test/fixtures/curves.sample.json
python3 -m unittest discover -s scripts -p "test_*.py"   # validate all datasets
```

Full geographic rebuild from raw GHSL/Natural Earth/WPP rasters (~900 MB download cached in `data/raw/`):

```bash
pip install -r scripts/requirements.txt
python3 scripts/build_regions.py
```

## Outputs

- `public/data/regions.json` — 445 cleaned `(country × IANA tzid)` regions covering 240 countries, total population 8,302,843,090
- `public/data/meta.json` — population vintage, polygon/timezone provenance, sliver count, and explicit 15+ adult fallback map
- `public/data/country_rates.json` — sourced per-country CBR, CDR, internet %, employment 15+ %, and ages 0–14 % from World Bank WDI
- `public/data/indicators.json` — global Planet indicators (`atmospheric-co2`, `co2-emissions`, `lightning`)
- `public/data/activities.json` — 48 audited counters with confidence grades, uncertainty ranges, covariates, explanations, and sources
- `public/data/curves.json` & `public/data/curves_meta.json` — 24-point normalized weekday/weekend curves with 26 calibrated country profiles

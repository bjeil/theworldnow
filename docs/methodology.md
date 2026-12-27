# Methodology

theworldnow shows **estimates, not live measurements** (except where an indicator is explicitly tagged **Observed**, such as NOAA Mauna Loa monthly mean CO₂). All computation happens locally in your browser from prebuilt static public datasets.

## Model

The smallest geographic unit is a **region = (country × IANA time zone)** built by intersecting Natural Earth 50m country polygons with `timezone-boundary-builder` 2024a polygons, then cleaned against the IANA `zone.tab`/`zone1970.tab` registry (`scripts/clean_regions.py`) to merge 625 foreign-timezone border slivers into the nearest legitimate zone of the same country while preserving all legitimate small zones (e.g., `America/Adak`, `Pacific/Chatham`, `Arctic/Longyearbyen`) and all 240 countries and microstates (**445 regions** total, exact population **8,302,843,090**).

### Core equations

For each regional activity `A` and region `r` at UTC instant `t`:

```text
rate_A,r(t)  = popFor(A, r) × effectiveNPerDay(A, iso3) × f_A(localTime_r(t), dayType_r(t)) / 86400
stock_A,r(t) =
  - state:  clamp(popFor(A, r) × (effectiveNPerDay / 24) × f_A, 0, popFor(A, r))
  - event:  rate_A,r(t) × duration_A   (omitted when displayMode = "rate-only")
```

- **Continuous cross-midnight interpolation:** `f_A` linearly interpolates between hourly knots of the 24-point weekday/weekend curve, bridging hour `23.x` directly into the **following day's** hour `0` (`Fri→Sat`, `Sun→Mon`). Weekday/weekend multipliers preserve the exact 7-day mean: `(5 × weekdayScale + 2 × weekendScale) / 7 = 1`.
- **Exact cumulative integration ("so far today"):** Integrates the exact same piecewise-linear curve using **trapezoids over both whole hours and the final partial hour** (with exact clamping splits where a segment crosses the population cap). On DST transition days (spring-forward 23h or fall-back 25h), integration runs in 15-minute UTC steps from local midnight so totals remain smooth and monotonic.
- **Awake/sleeping consistency:** For both current stock AND cumulative person-hours today, `awake` is derived strictly as `population − sleeping` (and `population × elapsedLocalHours − sleepingSoFarToday`). Net change/s of `awake` is `−sleepingNetChangePerSec`.
- **State vs event vs observation semantics:**
  - **States** (sleeping, awake, actively online, paid work, in daylight, …) report **headcount**, **net change/s** (`Δstock/Δt`, not gross entries), and cumulative **person-hours** since local midnight.
  - **Instantaneous events** (breathing, heartbeats, blinks, swallowing, births, deaths) report **rate/s** and cumulative count only (`stock = null`).
  - **Duration events** (flying, sex participants, drinking coffee/tea, cooking, …) report rate/s, daily count, and Little's law stock (`rate × duration`).
  - **Global indicators** (`scope: "global"`) are not disaggregated by country: `co2-emissions` and `lightning` extrapolate from `00:00 UTC`, while `atmospheric-co2` displays the latest NOAA monthly observation with its measurement period.
- **Daylight:** Computed directly from NOAA solar declination and equation of time against each region's population-weighted centroid (`src/lib/solar.ts`), using a smooth transition band across `[-0.833°, +0.833°]` solar elevation.

### Country covariates & daily curves

- **Sourced country rates (`public/data/country_rates.json`)** from World Bank WDI API v2 (CC BY 4.0):
  - `born` / `died`: UN WPP crude birth and death rates (`SP.DYN.CBRT.IN`, `SP.DYN.CDRT.IN`).
  - `online`, `scrolling-social`, `googling`: ITU internet penetration (`IT.NET.USER.ZS`). Note: Google search distribution does not zero out blocked markets (e.g., mainland China).
  - `working`: ILOSTAT modelled employment-to-population ratio 15+ (`SL.EMP.TOTL.SP.ZS`).
  - `in-school`: UN WPP ages 0–14 population share (`SP.POP.0014.TO.ZS`).
- **Missing 15+ adult populations:** 7 non-ISO or small territories (`ALA`, `CYN`, `IOA`, `KAS`, `KOS`, `NFK`, `SOL`) lacked UN WPP 15+ values and now use sourced World Bank WDI age-share / parent-territory fallbacks recorded explicitly in `public/data/meta.json`.
- **Calibrated curves (`public/data/curves.json`, `public/data/curves_meta.json`):** Sleep profiles are calibrated to published time-use survey shapes (~90% asleep around 03:00, ~3.7% midday, staying below the 100% cap). Regional schedule clusters cover 26 countries across Southern Europe/late-dinner, Nordic, Western/Central Europe, North America, Japan/South Korea, China, and India; remaining countries fall back to `_default`.

### Activity definitions & containment

- **Intimacy:** `sex` explicitly counts adult (15+) **person-participations** (half as many dyadic encounters) with session duration recalibrated to **19 min** (1,140 s; Corty & Guardiani 2008 / Miller & Byers 2004) rather than IELT (5.4 min). `male-ejaculation` (0.25/day) and `female-orgasm` (0.12/day) include **both partnered and solo** events. All three are hidden by default behind an opt-in 18+ toggle and excluded from default share links.
- **Online:** `online` is recalibrated from 16.3 h/day (whole population) to **6.0 h/day per internet user** (DataReportal 2025 × ITU penetration). Online sub-activities (social media, video, gaming) overlap and are **not** assumed additive.
- **Containment:** Only justified parent clamps are kept (`dreaming ≤ sleeping`, `peeing/pooping ≤ on-toilet`, `taking-a-bite ≤ eating`, `scrolling-social ≤ online`). `flying`, `on-toilet`, `waking-now`, `going-to-bed`, `sneezing`, `coughing`, and `farting` are no longer clamped to `awake`.
- **Uncertainty & confidence:** Every counter carries a confidence grade (`A` official/physical, `B` survey-based, `C` exploratory estimate), an indicative uncertainty range, and `exploratory: true` where no authoritative global survey exists.

## Map methodology

The interactive map (`src/components/WorldMap.svelte`) is lazy-loaded and renders **Natural Earth 50m** polygons using `d3-geo` Natural Earth projection:

- Joined to model regions via **ISO 3166-1 numeric codes** (`src/lib/geoJoin.ts`), with explicit name fallback only for the 5 unnumbered Natural Earth territories (`Somaliland`, `Kosovo`, `N. Cyprus`, `Indian Ocean Ter.`, `Siachen Glacier`). All 240 model countries resolve; unmatched territories (e.g., Antarctica) display "No modelled data".
- Defaults to **population-normalized (per capita)** shading (`% of pop` for states, `per 1M/s` for events), with a toggle for log-scaled **absolute** totals.
- Small states/microstates display clickable circle markers so they remain discoverable at world zoom.
- Includes a toggleable **day/night solar terminator**, a **UTC Time Explorer** scrubber (labelled as modelled preview), and an accessible, sortable **Country table** alternative.

## Data sources & licenses

| Dataset                         | Source                                          | Vintage / Pin                  | License                   |
| ------------------------------- | ----------------------------------------------- | ------------------------------ | ------------------------- |
| Country polygons (ISO numeric)  | Natural Earth 50m (`world-atlas@2.0.2`)         | commit `9380cca`               | Public Domain             |
| Timezone polygons               | timezone-boundary-builder + IANA `zone.tab`     | `2024a`                        | ODbL                      |
| Population raster (30 arc-sec)  | JRC GHSL `GHS_POP_E2020_GLOBE_R2023A_4326_30ss` | R2023A V1-0 (scaled to 2026)   | CC BY 4.0                 |
| Total & 15+ pop, CBR/CDR, 0–14% | UN WPP 2024 Medium / World Bank WDI             | 2024–2026                      | CC BY 3.0 IGO / CC BY 4.0 |
| Internet % / Employment %       | ITU & ILOSTAT via World Bank WDI API            | 2024–2025                      | CC BY 4.0                 |
| Atmospheric CO₂                 | NOAA GML Mauna Loa monthly mean                 | 2026-11 (refreshed via script) | Public Domain (US Gov)    |
| Fossil CO₂ emissions            | Global Carbon Budget 2024                       | 2024                           | CC BY 4.0                 |
| Lightning climatology           | NASA LIS/OTD                                    | 1995–2014                      | Public Domain (NASA)      |

### Refresh policy

All datasets are committed as static JSON in `public/data/`. `.github/workflows/refresh-data.yml` runs monthly (and on `workflow_dispatch`) to execute `python3 scripts/build_indicators.py` and `python3 scripts/build_country_rates.py --fixture`, validate datasets/tests/build, and open a pull request when upstream values change. You can also run those scripts manually anytime.

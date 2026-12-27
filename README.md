# theworldnow

Interactive, population-weighted estimates of what people around the world are doing right now — sleeping, eating, working, actively online, flying, being born, dying, in daylight, and more — modelled per country and IANA time zone.

**Static, local-first: no backend, no tracking. All computation happens in your browser.** Data is prebuilt as static JSON and hosted alongside the app at [theworldnow.net](https://theworldnow.net).

## Run

```bash
npm ci
npm run dev        # local dev server
npm run build      # static build -> dist/
npm run preview    # preview the production build
npm test           # vitest unit & component tests
npm run check      # svelte-check + types
npm run lint       # eslint
npm run format     # prettier --check
```

## Data

Static datasets live in `public/data/` and are built by the scripts in `scripts/` (see `scripts/README.md`):

- `regions.json` & `meta.json` — 445 cleaned `(country × IANA timezone)` regions across 240 countries, with GHSL/UN WPP provenance and explicit 15+ adult fallbacks
- `country_rates.json` — sourced per-country CBR, CDR, internet penetration, employment ratio, and ages 0–14 share (World Bank WDI API, CC BY 4.0)
- `indicators.json` — global Planet indicators (`atmospheric-co2` from NOAA Mauna Loa, `co2-emissions` from Global Carbon Budget 2024, `lightning` from NASA LIS/OTD)
- `activities.json` — 48 audited counters with confidence grades, uncertainty ranges, covariates, explanations, and sourced citations
- `curves.json` & `curves_meta.json` — 24-point weekday/weekend daily curves with 26 survey-calibrated country profiles

Validate all datasets with:

```bash
python3 -m unittest discover -s scripts -p "test_*.py"
```

## Architecture

- **Svelte 5 + Vite + TypeScript**, hand-written CSS with dark/light themes, no UI framework
- **Model (`src/lib/model.ts` + `src/lib/solar.ts`)**: runs in a Web Worker at 1 Hz with cached timezone offsets, continuous cross-midnight interpolation, exact trapezoidal & DST integration, awake/sleep consistency, and NOAA solar daylight
- **Map (`src/components/WorldMap.svelte`)**: lazy-loaded `d3-geo` Natural Earth choropleth (50m geometry fetched as a static JSON asset) joined by ISO 3166 numeric codes, toggleable day/night terminator, per-capita vs absolute scale, UTC time scrubber, small-country markers, and an accessible sortable country table
- **UI**: sticky header with live world population, headline KPI strip, keyboard-accessible category tabs, counter search, non-obscuring detail panel with 24h sparklines, and shareable URL hash state
- **CI & automation**: `.github/workflows/ci.yml` (`lint`, `format`, `check`, `test`, `build`, Python dataset validation), `.github/workflows/deploy.yml` (GitHub Pages), and `.github/workflows/refresh-data.yml` (monthly scheduled PR to refresh NOAA CO₂ and World Bank WDI rates)

## Content policy

To keep the site suitable for schools, workplaces, and link previews, the three explicit 18+ intimacy counters (`sex`, `male-ejaculation`, `female-orgasm`) are **hidden by default** (including from search results and share links). Non-explicit counters in the **Intimacy & feelings** tab (`kissing`, `hugging`) remain visible by default alongside an opt-in **Show 18+ counters** toggle stored locally in `localStorage`. Adult counter IDs are omitted from formatted share URLs by default, and the page title, meta description, and Open Graph metadata contain no explicit terms.

## Methodology & transparency

Every regional counter is an **estimate, not a live measurement**, while observed indicators (like Mauna Loa CO₂) show their observation date explicitly. See [`docs/methodology.md`](docs/methodology.md) and [`docs/performance.md`](docs/performance.md) for equations, sources, caveats, and licenses.

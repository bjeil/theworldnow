# Performance

## Optimizations

- **Cleaned region table:** Merging 625 foreign-timezone border slivers reduced the runtime region count from **1,131 → 445 regions** (preserving all 240 countries and exact world population), cutting per-tick work by ~60%.
- **Cached timezone math:** `src/lib/model.ts` caches IANA offset, local calendar date, weekday, DST status, and local midnight UTC per `(tzid, minuteBucket)` instead of invoking `Intl.DateTimeFormat.formatToParts` on every region every 100 ms.
- **Single-pass 1 Hz worker:** `src/lib/worker.ts` computes world and selected country in a single `tickPair()` call once per second (or immediately on selection/scrubber change) and strips `byCountry` maps for non-selected activities before `postMessage`.
- **Code-split lazy map:** `WorldMap.svelte` and `world-atlas/countries-50m.json` are loaded via dynamic `import()`, keeping the initial application JS bundle lean and removing Leaflet entirely.
- **Reduced DOM churn:** The interface updates at 1 Hz rather than 10 Hz, with `aria-live` announcing only user-initiated navigation/selection changes.

## Benchmark

`src/lib/perf.test.ts` benchmarks 50 single-pass `tickPair` calls over the full cleaned dataset (445 regions × 48 activities, alternating world and USA-filtered) and asserts the average is under **50 ms**.

Measured:

- Single-pass `tickPair` average: **15.09 ms** (445 regions × 48 activities)
- Initial JS bundle: **112.05 kB** (`40.76 kB` gzip), down from 981 kB (`306 kB` gzip)
- Lazy-loaded `WorldMap` chunk: **49.34 kB** (`19.52 kB` gzip)
- Lazy-loaded `countries-50m` chunk: **756.54 kB** (`233.04 kB` gzip)
- Web Worker bundle: **12.93 kB**

# Performance

## Optimizations

- **Cleaned region table:** Merging 625 foreign-timezone border slivers reduced the runtime region count from **1,131 → 445 regions** (preserving all 240 countries and exact world population), cutting per-tick work by ~60%.
- **Cached timezone math:** `src/lib/model.ts` caches IANA offset, local calendar date, weekday, DST status, and local midnight UTC per `(tzid, minuteBucket)` instead of invoking `Intl.DateTimeFormat.formatToParts` on every region every 100 ms.
- **Single-pass 1 Hz worker:** `src/lib/worker.ts` computes world and selected country in a single `tickPair()` call once per second (or immediately on selection/scrubber change) and strips `byCountry` maps for non-selected activities before `postMessage`.
- **Code-split lazy map:** `WorldMap.svelte` is loaded via dynamic `import()`, and `world-atlas/countries-50m.json` is imported with `?url` so Vite emits it as a hashed static `.json` asset fetched lazily at runtime instead of a >500 kB JS module chunk (eliminating Vite's chunk-size warning). Natural Earth **50m** is intentionally kept over **110m** because `countries-110m.json` only includes 177 geometries and drops 63 of the 240 model countries.
- **Reduced DOM churn:** The interface updates at 1 Hz rather than 10 Hz, with `aria-live` announcing only user-initiated navigation/selection changes.

## Benchmark

`src/lib/perf.test.ts` benchmarks 50 single-pass `tickPair` calls over the full cleaned dataset (445 regions × 48 activities, alternating world and USA-filtered) and asserts the average is under **50 ms**.

Measured:

- Single-pass `tickPair` average: **15.09 ms** (445 regions × 48 activities)
- Initial JS bundle: **107.19 kB** (`39.35 kB` gzip), down from 981 kB (`306 kB` gzip)
- Lazy-loaded `WorldMap` chunk: **44.68 kB** (`17.39 kB` gzip)
- Lazy-fetched `countries-50m` static JSON asset: **756.42 kB** (`242.72 kB` gzip)
- Web Worker bundle: **12.37 kB**

<script lang="ts">
  import { en } from "../lib/i18n";
  import { model } from "../lib/store";

  const d = en;
  let meta = $derived($model?.meta ?? null);
  let regionCount = $derived(meta?.regions ?? $model?.regions.length ?? 0);
  let countryCount = $derived(
    meta?.countries ?? new Set(($model?.regions ?? []).map((r) => r.iso3)).size,
  );
  let fallbackCount = $derived(Object.keys(meta?.adultPopFallbacks ?? {}).length);
</script>

<section class="methodology" aria-label={d.methodology}>
  <h2>{d.methodology}</h2>
  <p>
    Every regional counter is a model estimate computed locally in your browser once per second in a
    Web Worker — <strong>{d.estimateNote}</strong> Global observations (such as Mauna Loa CO₂) show their
    measurement period explicitly.
  </p>
  <ul>
    <li>
      <strong>Regions & baseline:</strong>
      {regionCount} cleaned <strong>country × IANA time zone</strong>
      regions covering {countryCount} countries and territories.
      {#if meta?.populationBaseline}
        Baseline: {meta.populationBaseline}.
      {/if}
      {#if meta?.sliversMerged}
        ({meta.sliversMerged} foreign-timezone border slivers merged into nearest legitimate zone.)
      {/if}
      {#if fallbackCount > 0}
        Missing 15+ adult shares ({fallbackCount} territories) use sourced parent/WDI fallbacks recorded
        in <code>meta.json</code>.
      {/if}
    </li>
    <li>
      <strong>Country covariates:</strong> Births and deaths use per-country UN WPP CBR/CDR; online and
      social media use ITU internet penetration; paid work uses ILOSTAT 15+ employment ratios; school
      attendance uses UN WPP 0–14 population share (all via World Bank WDI API).
    </li>
    <li>
      <strong>Continuous curves & exact integration:</strong> 24-point weekday/weekend curves interpolate
      continuously across hour and midnight boundaries (including Fri→Sat and Sun→Mon). "Today" integrates
      the exact same piecewise-linear curve with trapezoids over full and partial hours (and 15-minute
      UTC steps on DST transition days).
    </li>
    <li>
      <strong>State vs event semantics:</strong> State counters (e.g., sleeping, online, daylight)
      show current headcount, net change/s (Δstock/Δt, not gross entries), and cumulative
      <strong>person-hours</strong> since local midnight. Instantaneous events (heartbeats, breaths,
      births, deaths) show rates (/s) and daily counts only. Awake stock and person-hours are
      derived strictly as <code>population − sleeping</code>.
    </li>
    <li>
      <strong>Map:</strong> Natural Earth 50m polygons projected via <code>d3-geo</code> Natural Earth
      projection and joined by ISO 3166 numeric codes (with explicit fallback only for 5 unnumbered territories).
      Default coloring is population-normalized per capita.
    </li>
  </ul>
  <p class="muted">{d.attribution}</p>
</section>

<style>
  .methodology {
    border: 1px solid var(--border);
    border-radius: 0.75rem;
    padding: 1rem 1.25rem;
    background: var(--card-bg);
    font-size: 0.86rem;
    line-height: 1.5;
    margin-bottom: 1rem;
  }

  h2 {
    margin: 0 0 0.4rem;
    font-size: 1.1rem;
  }

  ul {
    padding-left: 1.2rem;
    margin: 0.5rem 0;
  }

  li {
    margin-bottom: 0.35rem;
  }

  code {
    color: var(--accent);
    font-size: 0.82rem;
  }
</style>

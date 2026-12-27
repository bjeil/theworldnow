<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { geoCircle, geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
  import type { Feature, FeatureCollection, Geometry } from "geojson";
  import { feature } from "topojson-client";
  import type { Topology } from "topojson-specification";
  import countries50mUrl from "world-atlas/countries-50m.json?url";
  import { SMALL_MARKER_ISO3, featureToIso3, scaleValue, sequentialColor } from "../lib/geoJoin";
  import { fmtBig, fmtLocalTime, fmtPct, fmtRate, fmtUtcTime } from "../lib/format";
  import { en } from "../lib/i18n";
  import { subsolarPoint } from "../lib/solar";
  import {
    model,
    selectedActivity,
    selectedIso3,
    simulatedUtc,
    theme,
    worldResult,
  } from "../lib/store";
  import Icon from "./Icon.svelte";

  const WIDTH = 960;
  const HEIGHT = 480;
  const d = en;

  interface MapFeatureItem {
    key: string;
    iso3: string | null;
    name: string;
    pathD: string;
    centroid: [number, number] | null;
    isSmallMarker: boolean;
  }

  let viewMode = $state<"map" | "table">("map");
  let scaleMode = $state<"normalized" | "absolute">("normalized");
  let showTerminator = $state(true);
  let hoveredIso3 = $state<string | null>(null);
  let hoveredUnmatched = $state<string | null>(null);
  let tableSearch = $state("");
  let tableSort = $state<"norm" | "abs" | "name">("norm");
  let isPlaying = $state(false);
  let playTimer: ReturnType<typeof setInterval> | null = null;
  let loadError = $state<string | null>(null);

  let mapFeatures = $state<MapFeatureItem[]>([]);
  let spherePath = $state("");
  let graticulePath = $state("");
  let loadingMap = $state(true);

  const projection = geoNaturalEarth1().fitExtent(
    [
      [10, 10],
      [WIDTH - 10, HEIGHT - 10],
    ],
    { type: "Sphere" },
  );
  const pathGen = geoPath(projection);

  onMount(async () => {
    spherePath = pathGen({ type: "Sphere" }) ?? "";
    graticulePath = pathGen(geoGraticule10()) ?? "";
    try {
      const resp = await fetch(countries50mUrl);
      if (!resp.ok) throw new Error(`Failed to load map geometry (HTTP ${resp.status})`);
      const topo = (await resp.json()) as Topology;
      const fc = feature(
        topo,
        topo.objects.countries as Parameters<typeof feature>[1],
      ) as unknown as FeatureCollection<Geometry, { name?: string }>;

      const seenMarker = new SvelteSet<string>();
      const built: MapFeatureItem[] = [];
      fc.features.forEach((f: Feature<Geometry, { name?: string }>, idx: number) => {
        const dStr = pathGen(f);
        if (!dStr) return;
        const iso3 = featureToIso3(f);
        const centroid = pathGen.centroid(f);
        const validCentroid =
          Number.isFinite(centroid[0]) && Number.isFinite(centroid[1]) ? centroid : null;
        const isSmallMarker = iso3 !== null && SMALL_MARKER_ISO3.has(iso3) && !seenMarker.has(iso3);
        if (isSmallMarker && iso3) seenMarker.add(iso3);
        built.push({
          key: `${iso3 ?? "unmatched"}-${idx}`,
          iso3,
          name: f.properties?.name ?? iso3 ?? "Unknown territory",
          pathD: dStr,
          centroid: validCentroid,
          isSmallMarker,
        });
      });
      mapFeatures = built;
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Failed to load map geometry";
    } finally {
      loadingMap = false;
    }
  });

  function stopPlayback() {
    if (playTimer !== null) clearInterval(playTimer);
    playTimer = null;
    isPlaying = false;
  }

  onDestroy(stopPlayback);

  function togglePlay() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if ($simulatedUtc === null) {
      simulatedUtc.set(Date.now());
    }
    isPlaying = true;
    playTimer = setInterval(() => {
      const cur = $simulatedUtc ?? Date.now();
      const dayStart = Date.UTC(
        new Date(cur).getUTCFullYear(),
        new Date(cur).getUTCMonth(),
        new Date(cur).getUTCDate(),
      );
      const offset = (cur - dayStart + 15 * 60_000) % 86_400_000;
      simulatedUtc.set(dayStart + offset);
    }, 350);
  }

  function handleScrub(e: Event) {
    const minutes = Number((e.target as HTMLInputElement).value);
    const ref = new Date($simulatedUtc ?? $worldResult?.utc ?? Date.now());
    const dayStart = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate());
    simulatedUtc.set(dayStart + minutes * 60_000);
  }

  let currentUtcMs = $derived($simulatedUtc ?? $worldResult?.utc ?? Date.now());
  let scrubMinutes = $derived.by(() => {
    const dt = new Date(currentUtcMs);
    return dt.getUTCHours() * 60 + dt.getUTCMinutes();
  });

  let activeActivityObj = $derived(
    $model?.activities.find((a) => a.id === $selectedActivity) ??
      $model?.activities.find((a) => a.id === "sleeping") ??
      null,
  );

  let isGlobalScope = $derived(activeActivityObj?.scope === "global");

  let countryMetaByIso = $derived.by(() => {
    const map = new SvelteMap<string, { name: string; tzids: string[]; pop: number }>();
    for (const r of $model?.regions ?? []) {
      const prev = map.get(r.iso3);
      if (prev) {
        if (!prev.tzids.includes(r.tzid)) prev.tzids.push(r.tzid);
        prev.pop += r.pop;
      } else {
        map.set(r.iso3, { name: r.name, tzids: [r.tzid], pop: r.pop });
      }
    }
    return map;
  });

  let activeTick = $derived(
    activeActivityObj ? ($worldResult?.activities[activeActivityObj.id] ?? null) : null,
  );

  let metricInfo = $derived.by(() => {
    const a = activeActivityObj;
    const byCountry = activeTick?.byCountry ?? {};
    const entries = Object.entries(byCountry);
    let minNorm = Number.POSITIVE_INFINITY;
    let maxNorm = 0;
    let minAbs = Number.POSITIVE_INFINITY;
    let maxAbs = 0;
    const values = new SvelteMap<string, { abs: number; norm: number; pop: number }>();

    const isState = a?.kind === "state";
    for (const [iso3, datum] of entries) {
      const abs = datum.value;
      const norm = isState ? datum.share : datum.share * 1e6; // states: fraction of pop; events: per 1M/s
      if (datum.pop > 0 && abs >= 0) {
        values.set(iso3, { abs, norm, pop: datum.pop });
        if (norm < minNorm) minNorm = norm;
        if (norm > maxNorm) maxNorm = norm;
        if (abs > 0 && abs < minAbs) minAbs = abs;
        if (abs > maxAbs) maxAbs = abs;
      }
    }
    if (!Number.isFinite(minNorm)) minNorm = 0;
    if (!Number.isFinite(minAbs)) minAbs = 0;
    const unitNorm = isState ? "% of pop" : `per 1M ${a?.unit ?? ""}/s`;
    const unitAbs = isState ? (a?.unit ?? "people") : `${a?.unit ?? "events"}/s`;
    return { values, minNorm, maxNorm, minAbs, maxAbs, unitNorm, unitAbs, isState };
  });

  let nightPath = $derived.by(() => {
    if (!showTerminator) return "";
    const sub = subsolarPoint(new Date(currentUtcMs));
    const antiLon = ((sub.lon + 180 + 180) % 360) - 180;
    const antiLat = -sub.lat;
    const nightGeo = geoCircle().center([antiLon, antiLat]).radius(90).precision(2)();
    return pathGen(nightGeo) ?? "";
  });

  let fallbackMarkers = $derived.by(() => {
    if (!$model || mapFeatures.length === 0) return [];
    const present = new SvelteSet<string>();
    for (const f of mapFeatures) {
      if (f.iso3) present.add(f.iso3);
    }
    const out: { iso3: string; name: string; x: number; y: number }[] = [];
    for (const [iso3, meta] of countryMetaByIso.entries()) {
      if (meta.pop <= 0 || present.has(iso3)) continue;
      const r = $model.regions.find((reg) => reg.iso3 === iso3);
      if (!r) continue;
      const pt = projection([r.lon, r.lat]);
      if (pt) out.push({ iso3, name: meta.name, x: pt[0], y: pt[1] });
    }
    return out;
  });

  let selectedTzPoints = $derived.by(() => {
    if (!$selectedIso3 || !$model) return [];
    const rs = $model.regions.filter((r) => r.iso3 === $selectedIso3);
    if (rs.length <= 1) return [];
    return rs
      .map((r) => {
        const pt = projection([r.lon, r.lat]);
        return pt ? { tzid: r.tzid, x: pt[0], y: pt[1], pop: r.pop } : null;
      })
      .filter((x): x is { tzid: string; x: number; y: number; pop: number } => x !== null);
  });

  let inspectIso3 = $derived(hoveredIso3 ?? $selectedIso3);
  let inspectData = $derived.by(() => {
    if (!inspectIso3) return null;
    const meta = countryMetaByIso.get(inspectIso3);
    const val = metricInfo.values.get(inspectIso3);
    if (!meta) return null;
    const sampleTzs = meta.tzids
      .slice(0, 3)
      .map((tz) => `${tz.split("/").pop()?.replace(/_/g, " ")} ${fmtLocalTime(currentUtcMs, tz)}`);
    const moreTzs = meta.tzids.length > 3 ? ` (+${meta.tzids.length - 3} zones)` : "";
    return {
      iso3: inspectIso3,
      name: meta.name,
      tzLabel: `${sampleTzs.join(" · ")}${moreTzs}`,
      normText: val
        ? metricInfo.isState
          ? `${fmtPct(val.norm)} ${d.ofPop}`
          : `${fmtRate(val.norm)} / 1M /s`
        : d.noDataTerritory,
      absText: val
        ? metricInfo.isState
          ? `${fmtBig(val.abs)} ${activeActivityObj?.unit ?? "people"}`
          : `${fmtRate(val.abs)} /s`
        : "—",
    };
  });

  function hasPopData(iso3: string | null): boolean {
    return iso3 !== null && (countryMetaByIso.get(iso3)?.pop ?? 0) > 0;
  }

  let tableRows = $derived.by(() => {
    const q = tableSearch.trim().toLowerCase();
    const rows = [];
    for (const [iso3, meta] of countryMetaByIso.entries()) {
      if (meta.pop <= 0) continue;
      if (q && !meta.name.toLowerCase().includes(q) && !iso3.toLowerCase().includes(q)) continue;
      const val = metricInfo.values.get(iso3);
      rows.push({
        iso3,
        name: meta.name,
        tzCount: meta.tzids.length,
        localTime: meta.tzids[0] ? fmtLocalTime(currentUtcMs, meta.tzids[0]) : "—",
        norm: val?.norm ?? 0,
        abs: val?.abs ?? 0,
        hasData: val !== undefined,
      });
    }
    rows.sort((a, b) => {
      if (tableSort === "name") return a.name.localeCompare(b.name);
      if (tableSort === "abs") return b.abs - a.abs;
      return b.norm - a.norm;
    });
    return rows;
  });

  function fillForIso(iso3: string | null): string {
    if (isGlobalScope) {
      return $theme === "light" ? "#cbd5e1" : "#1e293b";
    }
    if (!hasPopData(iso3)) return $theme === "light" ? "#e2e8f0" : "#18212f";
    const entry = iso3 ? metricInfo.values.get(iso3) : undefined;
    if (!entry) return $theme === "light" ? "#e2e8f0" : "#18212f";
    const t =
      scaleMode === "normalized"
        ? scaleValue(entry.norm, metricInfo.minNorm, metricInfo.maxNorm, "normalized")
        : scaleValue(entry.abs, metricInfo.minAbs, metricInfo.maxAbs, "absolute");
    return sequentialColor(t, $theme);
  }

  function handleCountryClick(iso3: string | null) {
    if (!iso3 || !hasPopData(iso3)) return;
    selectedIso3.set($selectedIso3 === iso3 ? null : iso3);
  }

  function fmtLegendVal(v: number): string {
    if (scaleMode === "normalized") {
      return metricInfo.isState ? fmtPct(v) : `${fmtRate(v)}`;
    }
    return metricInfo.isState ? fmtBig(v) : fmtRate(v);
  }
</script>

<section class="map-panel" aria-label="Interactive global activity map">
  <div class="map-controls">
    <div class="control-group">
      <label class="sr-only" for="map-activity-select">Map activity</label>
      <select
        id="map-activity-select"
        class="ctrl-select"
        value={$selectedActivity}
        onchange={(e) => selectedActivity.set((e.target as HTMLSelectElement).value)}
      >
        {#each $model?.activities ?? [] as a (a.id)}
          <option value={a.id}>{a.label}</option>
        {/each}
      </select>

      <div class="segmented" role="group" aria-label="Map scale">
        <button
          class:active={scaleMode === "normalized"}
          aria-pressed={scaleMode === "normalized"}
          disabled={isGlobalScope}
          onclick={() => (scaleMode = "normalized")}
        >
          {d.normalizedScale}
        </button>
        <button
          class:active={scaleMode === "absolute"}
          aria-pressed={scaleMode === "absolute"}
          disabled={isGlobalScope}
          onclick={() => (scaleMode = "absolute")}
        >
          {d.absoluteScale}
        </button>
      </div>
    </div>

    <div class="control-group">
      <button
        class="ctrl-btn"
        class:active={showTerminator}
        aria-pressed={showTerminator}
        onclick={() => (showTerminator = !showTerminator)}
      >
        <Icon name="moon" size={14} />
        {d.terminatorToggle}
      </button>
      <div class="segmented" role="group" aria-label="Map view mode">
        <button
          class:active={viewMode === "map"}
          aria-pressed={viewMode === "map"}
          onclick={() => (viewMode = "map")}
        >
          <Icon name="globe" size={14} />
          {d.mapTab}
        </button>
        <button
          class:active={viewMode === "table"}
          aria-pressed={viewMode === "table"}
          onclick={() => (viewMode = "table")}
        >
          <Icon name="table" size={14} />
          {d.tableTab}
        </button>
      </div>
    </div>
  </div>

  {#if isGlobalScope}
    <div class="notice">{d.globalScopeNotice}</div>
  {/if}

  {#if viewMode === "map"}
    <div class="map-frame">
      {#if loadingMap}
        <div class="map-status">Loading map geometry…</div>
      {:else if loadError}
        <div class="map-status" role="alert">{loadError}</div>
      {:else}
        <svg
          viewBox="0 0 {WIDTH} {HEIGHT}"
          class="map-svg"
          role="img"
          aria-label="World choropleth map for {activeActivityObj?.label ??
            'activity'} ({scaleMode === 'normalized' ? metricInfo.unitNorm : metricInfo.unitAbs})"
        >
          <path d={spherePath} class="sphere" />
          <path d={graticulePath} class="graticule" />

          {#each mapFeatures as f (f.key)}
            {#if hasPopData(f.iso3)}
              <path
                d={f.pathD}
                fill={fillForIso(f.iso3)}
                class="country clickable"
                class:selected={f.iso3 === $selectedIso3}
                onclick={() => handleCountryClick(f.iso3)}
                onmouseenter={() => {
                  hoveredIso3 = f.iso3;
                  hoveredUnmatched = null;
                }}
                onmouseleave={() => (hoveredIso3 = null)}
                onfocus={() => {
                  hoveredIso3 = f.iso3;
                  hoveredUnmatched = null;
                }}
                onblur={() => (hoveredIso3 = null)}
                tabindex="0"
                role="button"
                aria-label={`${f.name} (${f.iso3})`}
                onkeydown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCountryClick(f.iso3);
                  }
                }}
              />
            {:else}
              <path
                d={f.pathD}
                fill={fillForIso(f.iso3)}
                class="country"
                aria-label={`${f.name} — ${d.noDataTerritory}`}
                onmouseenter={() => {
                  hoveredIso3 = null;
                  hoveredUnmatched = f.name;
                }}
                onmouseleave={() => (hoveredUnmatched = null)}
                role="img"
              />
            {/if}
          {/each}

          {#if nightPath}
            <path d={nightPath} class="night-overlay" pointer-events="none" />
          {/if}

          {#each mapFeatures.filter((x) => x.isSmallMarker && x.centroid && hasPopData(x.iso3)) as m (`dot-${m.iso3}`)}
            <circle
              cx={m.centroid![0]}
              cy={m.centroid![1]}
              r={m.iso3 === $selectedIso3 ? 5.5 : 3.2}
              fill={fillForIso(m.iso3)}
              class="small-dot"
              class:selected={m.iso3 === $selectedIso3}
              onclick={() => handleCountryClick(m.iso3)}
              onmouseenter={() => {
                hoveredIso3 = m.iso3;
                hoveredUnmatched = null;
              }}
              onmouseleave={() => (hoveredIso3 = null)}
              role="button"
              tabindex="0"
              aria-label={`${m.name} (${m.iso3})`}
              onkeydown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleCountryClick(m.iso3);
                }
              }}
            />
          {/each}

          {#each fallbackMarkers as m (`fb-${m.iso3}`)}
            <circle
              cx={m.x}
              cy={m.y}
              r={m.iso3 === $selectedIso3 ? 5.5 : 3.2}
              fill={fillForIso(m.iso3)}
              class="small-dot"
              class:selected={m.iso3 === $selectedIso3}
              onclick={() => handleCountryClick(m.iso3)}
              onmouseenter={() => {
                hoveredIso3 = m.iso3;
                hoveredUnmatched = null;
              }}
              onmouseleave={() => (hoveredIso3 = null)}
              role="button"
              tabindex="0"
              aria-label={`${m.name} (${m.iso3})`}
              onkeydown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleCountryClick(m.iso3);
                }
              }}
            />
          {/each}

          {#each selectedTzPoints as tz (tz.tzid)}
            <circle cx={tz.x} cy={tz.y} r="3" class="tz-dot" pointer-events="none">
              <title>{tz.tzid}: {fmtLocalTime(currentUtcMs, tz.tzid)}</title>
            </circle>
          {/each}
        </svg>
      {/if}
    </div>

    <div class="map-readout" aria-live="off">
      {#if inspectData}
        <div class="readout-main">
          <strong>{inspectData.name}</strong>
          <span class="badge-iso">{inspectData.iso3}</span>
          <span class="readout-metric">{inspectData.normText}</span>
          <span class="muted">· {inspectData.absText}</span>
        </div>
        <div class="readout-sub muted">{inspectData.tzLabel}</div>
      {:else if hoveredUnmatched}
        <div class="readout-main">
          <strong>{hoveredUnmatched}</strong>
          <span class="muted">— {d.noDataTerritory}</span>
        </div>
      {:else}
        <div class="readout-main muted">
          Hover or tap a country to inspect its local time and modelled estimate. Click to filter.
        </div>
      {/if}
    </div>

    <div class="legend-row">
      {#if !isGlobalScope}
        <div class="legend">
          <span class="legend-val">
            {fmtLegendVal(scaleMode === "normalized" ? metricInfo.minNorm : metricInfo.minAbs)}
          </span>
          <div
            class="legend-bar"
            style="background: linear-gradient(90deg, {sequentialColor(
              0,
              $theme,
            )}, {sequentialColor(0.5, $theme)}, {sequentialColor(1, $theme)});"
          ></div>
          <span class="legend-val">
            {fmtLegendVal(scaleMode === "normalized" ? metricInfo.maxNorm : metricInfo.maxAbs)}
          </span>
          <span class="legend-unit">
            {scaleMode === "normalized" ? metricInfo.unitNorm : `${metricInfo.unitAbs} (log scale)`}
          </span>
        </div>
      {/if}
      <div class="legend-nodata">
        <span class="swatch-nodata"></span>
        <span>{d.noDataTerritory}</span>
      </div>
    </div>
  {:else}
    <div class="table-wrap">
      <div class="table-toolbar">
        <input
          type="search"
          bind:value={tableSearch}
          placeholder={d.searchCountry}
          aria-label="Filter countries in table"
        />
        <select bind:value={tableSort} aria-label="Sort countries">
          <option value="norm">Sort: {metricInfo.unitNorm}</option>
          <option value="abs">Sort: {metricInfo.unitAbs}</option>
          <option value="name">Sort: Name</option>
        </select>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Country</th>
              <th>Local time</th>
              <th class="num">{metricInfo.unitNorm}</th>
              <th class="num">{metricInfo.unitAbs}</th>
            </tr>
          </thead>
          <tbody>
            {#each tableRows as row (row.iso3)}
              <tr class:selected={row.iso3 === $selectedIso3}>
                <td>
                  <button class="row-btn" onclick={() => handleCountryClick(row.iso3)}>
                    {row.name}
                    <span class="muted">({row.iso3})</span>
                  </button>
                </td>
                <td class="mono">
                  {row.localTime}{#if row.tzCount > 1}<span class="muted">
                      +{row.tzCount - 1}</span
                    >{/if}
                </td>
                <td class="num mono">
                  {#if row.hasData && !isGlobalScope}
                    {metricInfo.isState ? fmtPct(row.norm) : fmtRate(row.norm)}
                  {:else}
                    —
                  {/if}
                </td>
                <td class="num mono">
                  {#if row.hasData && !isGlobalScope}
                    {metricInfo.isState ? fmtBig(row.abs) : fmtRate(row.abs)}
                  {:else}
                    —
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}

  <div class="scrubber">
    <button
      class="ctrl-btn"
      class:active={$simulatedUtc === null && !isPlaying}
      onclick={() => {
        stopPlayback();
        simulatedUtc.set(null);
      }}
    >
      {d.liveBtn}
    </button>
    <button class="ctrl-btn" onclick={togglePlay} aria-label={isPlaying ? d.pauseBtn : d.playBtn}>
      <Icon name={isPlaying ? "pause" : "play"} size={14} />
      {isPlaying ? d.pauseBtn : d.playBtn}
    </button>
    <input
      type="range"
      min="0"
      max="1435"
      step="5"
      value={scrubMinutes}
      oninput={handleScrub}
      aria-label="Preview UTC time of day"
    />
    <span class="scrub-time mono">{fmtUtcTime(currentUtcMs)}</span>
  </div>
  <p class="map-meta muted">
    {#if $simulatedUtc !== null}<strong>{d.timePreviewNote}.</strong>
    {/if}{d.mapNote}
  </p>
</section>

<style>
  .map-panel {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 0.85rem;
    padding: 0.85rem;
  }

  .map-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .control-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }

  .ctrl-select,
  .ctrl-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--border);
    border-radius: 0.45rem;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;
  }

  .ctrl-btn.active {
    border-color: var(--accent);
    color: var(--accent);
  }

  .segmented {
    display: inline-flex;
    border: 1px solid var(--border);
    border-radius: 0.45rem;
    overflow: hidden;
  }

  .segmented button {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.35rem 0.6rem;
    border: 0;
    background: var(--bg);
    color: var(--muted);
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
  }

  .segmented button.active {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  .segmented button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .notice {
    padding: 0.45rem 0.7rem;
    border-radius: 0.45rem;
    background: var(--hover-bg);
    border: 1px solid var(--border);
    color: var(--fg);
    font-size: 0.8rem;
  }

  .map-frame {
    position: relative;
    width: 100%;
    aspect-ratio: 2 / 1;
    border-radius: 0.6rem;
    overflow: hidden;
    background: var(--map-ocean);
    border: 1px solid var(--border);
  }

  .map-svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .sphere {
    fill: var(--map-ocean);
  }

  .graticule {
    fill: none;
    stroke: var(--map-graticule);
    stroke-width: 0.45;
  }

  .country {
    stroke: var(--map-country-border);
    stroke-width: 0.45;
    transition: fill 0.25s ease;
  }

  .country.clickable {
    cursor: pointer;
  }

  .country.clickable:hover,
  .country.clickable:focus-visible {
    stroke: var(--accent);
    stroke-width: 1.2;
    outline: none;
  }

  .country.selected {
    stroke: var(--fg);
    stroke-width: 1.6;
  }

  .night-overlay {
    fill: var(--map-night);
  }

  .small-dot {
    stroke: var(--bg);
    stroke-width: 0.8;
    cursor: pointer;
  }

  .small-dot.selected {
    stroke: var(--fg);
    stroke-width: 1.5;
  }

  .tz-dot {
    fill: var(--accent-warm);
    stroke: var(--bg);
    stroke-width: 0.8;
  }

  .map-status {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .map-readout {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
    min-height: 1.5rem;
    font-size: 0.82rem;
    padding: 0.15rem 0.2rem;
  }

  .readout-main {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem;
  }

  .badge-iso {
    font-family: ui-monospace, monospace;
    font-size: 0.72rem;
    padding: 0.05rem 0.3rem;
    border-radius: 0.25rem;
    background: var(--hover-bg);
    color: var(--muted);
  }

  .readout-metric {
    font-weight: 600;
    color: var(--accent);
    font-variant-numeric: tabular-nums;
  }

  .legend-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    font-size: 0.75rem;
    color: var(--muted);
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .legend-bar {
    width: 7rem;
    height: 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--border);
  }

  .legend-val {
    font-variant-numeric: tabular-nums;
  }

  .legend-nodata {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .swatch-nodata {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 2px;
    border: 1px solid var(--map-country-border);
    background: var(--map-nodata);
  }

  .scrubber {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding-top: 0.3rem;
    border-top: 1px solid var(--border);
  }

  .scrubber input[type="range"] {
    flex: 1 1 8rem;
    accent-color: var(--accent);
  }

  .scrub-time {
    font-size: 0.8rem;
    min-width: 5.5rem;
    text-align: right;
  }

  .table-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .table-toolbar {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .table-toolbar input,
  .table-toolbar select {
    padding: 0.38rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.45rem;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.82rem;
  }

  .table-toolbar input {
    flex: 1 1 12rem;
  }

  .table-scroll {
    max-height: 22rem;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.82rem;
  }

  th {
    position: sticky;
    top: 0;
    background: var(--bg);
    text-align: left;
    padding: 0.45rem 0.6rem;
    border-bottom: 1px solid var(--border);
    font-weight: 600;
  }

  td {
    padding: 0.35rem 0.6rem;
    border-bottom: 1px solid var(--border);
  }

  tr.selected {
    background: var(--hover-bg);
  }

  .row-btn {
    border: 0;
    background: none;
    color: var(--fg);
    font: inherit;
    text-align: left;
    cursor: pointer;
    padding: 0;
  }

  .row-btn:hover {
    color: var(--accent);
    text-decoration: underline;
  }

  .num {
    text-align: right;
  }

  .mono {
    font-variant-numeric: tabular-nums;
  }

  .map-meta {
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.4;
  }
</style>

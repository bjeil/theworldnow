<script lang="ts">
  import { onMount, type Component } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import CounterCard from "./components/CounterCard.svelte";
  import CountryFilter from "./components/CountryFilter.svelte";
  import DetailPanel from "./components/DetailPanel.svelte";
  import Icon from "./components/Icon.svelte";
  import Methodology from "./components/Methodology.svelte";
  import { isAdultActivity } from "./lib/contentPolicy";
  import { fmtBig, fmtLocalTime, fmtRate } from "./lib/format";
  import { en } from "./lib/i18n";
  import {
    activeTab,
    model,
    selectedActivity,
    selectedIso3,
    showAdultContent,
    simulatedUtc,
    start,
    stop,
    theme,
    tickResult,
    worldResult,
  } from "./lib/store";
  import { formatHashState, parseHashState } from "./lib/urlState";

  const d = en;

  let showMethodology = $state(false);
  let searchQuery = $state("");
  let liveAnnouncement = $state("");
  let MapComponent = $state<Component | null>(null);
  let hashHydrated = false;

  onMount(() => {
    const initial = parseHashState(window.location.hash);
    if (initial.tab) activeTab.set(initial.tab);
    if (initial.activity) {
      selectedActivity.set(
        isAdultActivity(initial.activity) && !$showAdultContent ? "sleeping" : initial.activity,
      );
    }
    if (initial.country) selectedIso3.set(initial.country);
    hashHydrated = true;

    start();
    // Lazy-load the interactive map (and world-atlas TopoJSON) into its own chunk
    import("./components/WorldMap.svelte").then((m) => {
      MapComponent = m.default as unknown as Component;
    });

    const onHashChange = () => {
      const next = parseHashState(window.location.hash);
      if (next.tab) activeTab.set(next.tab);
      if (next.activity) {
        selectedActivity.set(
          isAdultActivity(next.activity) && !$showAdultContent ? "sleeping" : next.activity,
        );
      }
      selectedIso3.set(next.country);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      stop();
    };
  });

  // Sync user selection into URL hash without cluttering history
  $effect(() => {
    const nextHash = formatHashState({
      tab: $activeTab,
      activity: $selectedActivity,
      country: $selectedIso3,
    });
    if (!hashHydrated || typeof window === "undefined") return;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(
        null,
        "",
        nextHash || window.location.pathname + window.location.search,
      );
    }
  });

  let tabs = $derived.by(() => {
    if (!$model) return [];
    const groupOrder = [...new Set($model.activities.map((a) => a.group))];
    return [
      { id: "overview", title: d.groupTitles.overview ?? "Overview" },
      ...groupOrder.map((g) => ({ id: g, title: d.groupTitles[g] ?? g })),
    ];
  });

  let headlineActivities = $derived(
    ($model?.activities ?? []).filter((a) => a.headline).slice(0, 6),
  );

  let visibleActivities = $derived.by(() => {
    if (!$model) return [];
    const q = searchQuery.trim().toLowerCase();
    const allowed = (id: string) => $showAdultContent || !isAdultActivity(id);
    if (q) {
      return $model.activities.filter(
        (a) =>
          allowed(a.id) &&
          (a.label.toLowerCase().includes(q) ||
            a.group.toLowerCase().includes(q) ||
            a.id.toLowerCase().includes(q) ||
            (a.explanation ?? "").toLowerCase().includes(q)),
      );
    }
    if ($activeTab === "overview") {
      return $model.activities.filter((a) => a.headline && allowed(a.id));
    }
    return $model.activities.filter((a) => a.group === $activeTab && allowed(a.id));
  });

  let activeActivityObj = $derived.by(() => {
    const fallback =
      $model?.activities.find((a) => a.id === "sleeping") ?? $model?.activities[0] ?? null;
    if (!$showAdultContent && isAdultActivity($selectedActivity)) {
      return fallback;
    }
    return $model?.activities.find((a) => a.id === $selectedActivity) ?? fallback;
  });

  let selectedCountryName = $derived(
    $selectedIso3
      ? ($model?.regions.find((r) => r.iso3 === $selectedIso3)?.name ?? $selectedIso3)
      : null,
  );

  let tzids = $derived(
    $selectedIso3
      ? [
          ...new Set(
            ($model?.regions ?? []).filter((r) => r.iso3 === $selectedIso3).map((r) => r.tzid),
          ),
        ]
      : [],
  );

  let top10 = $derived.by(() => {
    if (!activeActivityObj || !$worldResult || !$model) return [];
    const entries = Object.entries($worldResult.activities[activeActivityObj.id]?.byCountry ?? {});
    return entries
      .map(([iso3, datum]) => ({
        iso3,
        name: $model!.regions.find((r) => r.iso3 === iso3)?.name ?? iso3,
        value: datum.value,
        share: datum.share,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  });

  let shares = $derived.by(() => {
    const out = new SvelteMap<string, number>();
    if (!$selectedIso3 || !$worldResult || !$tickResult || !$model) return out;
    for (const a of $model.activities) {
      if (a.scope === "global") continue;
      const w = $worldResult.activities[a.id];
      const v = $tickResult.activities[a.id];
      if (!w || !v) continue;
      if (a.kind === "state") {
        if (w.stock && w.stock > 0 && v.stock !== null) out.set(a.id, v.stock / w.stock);
      } else if (w.rate && w.rate > 0 && v.rate !== null) {
        out.set(a.id, v.rate / w.rate);
      }
    }
    return out;
  });

  let currentUtcMs = $derived($simulatedUtc ?? $worldResult?.utc ?? Date.now());
  let themeToggleLabel = $derived($theme === "dark" ? d.switchToLight : d.switchToDark);

  function selectActivity(id: string) {
    selectedActivity.set(id);
    const label = $model?.activities.find((a) => a.id === id)?.label ?? id;
    liveAnnouncement = `Selected counter: ${label}`;
  }

  function selectCountry(iso3: string) {
    const next = $selectedIso3 === iso3 ? null : iso3;
    selectedIso3.set(next);
    const name = next ? ($model?.regions.find((r) => r.iso3 === next)?.name ?? next) : d.world;
    liveAnnouncement = `Filtered to ${name}`;
  }

  function selectTab(id: string) {
    activeTab.set(id);
    searchQuery = "";
    const title = tabs.find((t) => t.id === id)?.title ?? id;
    liveAnnouncement = `Showing ${title}`;
  }

  function setAdultContent(enabled: boolean) {
    showAdultContent.set(enabled);
    if (!enabled && isAdultActivity($selectedActivity)) {
      selectedActivity.set("sleeping");
    }
    liveAnnouncement = enabled ? "18+ intimacy counters shown" : "18+ intimacy counters hidden";
  }

  function onTabKeyDown(e: KeyboardEvent, idx: number) {
    if (tabs.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const target = tabs[nextIdx];
      if (target) {
        selectTab(target.id);
        const btn = document.getElementById(`tab-${target.id}`);
        btn?.focus();
      }
    }
  }

  async function copyShareLink(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.clipboard) return false;
    try {
      await navigator.clipboard.writeText(window.location.href);
      liveAnnouncement = "Share link copied to clipboard";
      return true;
    } catch {
      return false;
    }
  }
</script>

<header class="site-header">
  <div class="header-inner">
    <div class="brand-block">
      <a
        class="brand"
        href="#overview"
        onclick={(e) => {
          e.preventDefault();
          selectTab("overview");
        }}
      >
        <Icon name="globe" size={20} />
        <span>{d.brand}</span>
      </a>
      {#if $tickResult}
        <div class="pop-pill" title="UN WPP 2024 Medium estimate, live">
          <span class="pop-val">{fmtBig($tickResult.population)}</span>
          {#if !$selectedIso3}
            <span class="pop-net">
              +{fmtRate(
                ($tickResult.activities["born"]?.rate ?? 0) -
                  ($tickResult.activities["died"]?.rate ?? 0),
              )}/s
            </span>
          {:else}
            <span class="pop-net">{selectedCountryName}</span>
          {/if}
        </div>
      {/if}
    </div>

    <div class="header-controls">
      <CountryFilter />
      <button
        class="icon-btn"
        onclick={() => theme.set($theme === "dark" ? "light" : "dark")}
        aria-label={themeToggleLabel}
        title={themeToggleLabel}
      >
        <Icon name={$theme === "dark" ? "sun" : "moon"} size={16} />
        <span class="btn-text">{themeToggleLabel}</span>
      </button>
      <button
        class="icon-btn"
        aria-expanded={showMethodology}
        onclick={() => (showMethodology = !showMethodology)}
      >
        <Icon name="info" size={16} />
        <span class="btn-text">{showMethodology ? d.hideMethodology : d.methodology}</span>
      </button>
    </div>
  </div>
</header>

<main>
  <section class="intro">
    <h1>
      {selectedCountryName ? `${d.headlineSelectedPrefix} ${selectedCountryName}` : d.headlineTitle}
    </h1>
    <p class="tagline muted">
      {d.tagline}
      {#if tzids.length > 0 && $tickResult}
        <span class="tz-inline">
          {#each tzids.slice(0, 4) as tz (tz)}
            <span class="tz-chip"
              >{tz.split("/").pop()?.replace(/_/g, " ")} {fmtLocalTime(currentUtcMs, tz)}</span
            >
          {/each}
          {#if tzids.length > 4}
            <span class="tz-chip">+{tzids.length - 4} zones</span>
          {/if}
        </span>
      {/if}
    </p>
  </section>

  {#if showMethodology}
    <Methodology />
  {/if}

  <div class="sr-only" aria-live="polite">{liveAnnouncement}</div>

  {#if !$model}
    <p class="loading">{d.loading}</p>
  {:else}
    <!-- Headline KPI strip -->
    <section class="hero-strip" aria-label="Headline measures">
      {#each headlineActivities as a (a.id)}
        <CounterCard
          activity={a}
          value={$tickResult?.activities[a.id]}
          population={$tickResult?.population ?? 0}
          share={shares.get(a.id) ?? null}
          selected={activeActivityObj?.id === a.id}
          compact={true}
          onSelect={() => selectActivity(a.id)}
        />
      {/each}
    </section>

    <!-- Primary workspace: interactive map + non-obscuring detail panel -->
    <div class="workspace">
      <div class="workspace-map">
        {#if MapComponent}
          <MapComponent />
        {:else}
          <div class="map-placeholder">Loading interactive map…</div>
        {/if}
      </div>
      <div class="workspace-detail">
        {#if activeActivityObj}
          <DetailPanel
            model={$model}
            activity={activeActivityObj}
            value={$tickResult?.activities[activeActivityObj.id]}
            worldValue={$worldResult?.activities[activeActivityObj.id]}
            utcMs={currentUtcMs}
            selectedIso3={$selectedIso3}
            {top10}
            onSelectCountry={selectCountry}
            onCopyLink={copyShareLink}
          />
        {/if}
      </div>
    </div>

    <!-- Grouped tabs & search -->
    <div class="nav-bar">
      <div class="tablist" role="tablist" aria-label="Counter categories">
        {#each tabs as t, i (t.id)}
          <button
            id="tab-{t.id}"
            role="tab"
            aria-selected={$activeTab === t.id && !searchQuery.trim()}
            aria-controls="counters-panel"
            tabindex={$activeTab === t.id ? 0 : -1}
            class="tab"
            class:active={$activeTab === t.id && !searchQuery.trim()}
            onclick={() => selectTab(t.id)}
            onkeydown={(e) => onTabKeyDown(e, i)}
          >
            <Icon name={t.id} size={14} />
            <span>{t.title}</span>
          </button>
        {/each}
      </div>
      <div class="search-box">
        <Icon name="search" size={14} />
        <input
          type="search"
          bind:value={searchQuery}
          placeholder={d.searchCounter}
          aria-label={d.searchCounter}
        />
      </div>
    </div>

    <div
      id="counters-panel"
      role="tabpanel"
      aria-labelledby="tab-{$activeTab}"
      class="counters-section"
    >
      {#if $activeTab === "sex" && !searchQuery.trim()}
        <div class="content-gate" role="region" aria-label="Adult content preference">
          <p>{$showAdultContent ? d.adultShownNote : d.adultHiddenNote}</p>
          <button
            type="button"
            class="gate-btn"
            onclick={() => setAdultContent(!$showAdultContent)}
          >
            {$showAdultContent ? d.hideAdultBtn : d.showAdultBtn}
          </button>
        </div>
      {/if}
      {#if visibleActivities.length === 0}
        <p class="muted empty-state">{d.noMatch}</p>
      {:else}
        <div class="grid">
          {#each visibleActivities as a (a.id)}
            <CounterCard
              activity={a}
              value={$tickResult?.activities[a.id]}
              population={$tickResult?.population ?? 0}
              share={shares.get(a.id) ?? null}
              selected={activeActivityObj?.id === a.id}
              onSelect={() => selectActivity(a.id)}
            />
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</main>

<footer class="site-footer">
  <div class="footer-inner">
    <p>
      {d.privacyFooter}
      {#if $model?.meta}
        · Data vintage: UN WPP {$model.meta.populationYear} · {$model.meta.regions} regions / {$model
          .meta.countries ?? 240} countries
      {/if}
    </p>
    <p class="muted">
      {d.attribution}
      · <button class="link-btn" onclick={() => (showMethodology = true)}>{d.methodology}</button>
      · <a href="https://github.com/bjeil/theworldnow" target="_blank" rel="noreferrer">GitHub</a>
    </p>
  </div>
</footer>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 1000;
    background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
  }

  .header-inner {
    max-width: 82rem;
    margin: 0 auto;
    padding: 0.65rem 1rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .brand-block {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--fg);
    text-decoration: none;
    font-weight: 800;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }

  .pop-pill {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--card-bg);
    font-variant-numeric: tabular-nums;
  }

  .pop-val {
    font-weight: 700;
    font-size: 0.88rem;
    color: var(--accent);
  }

  .pop-net {
    font-size: 0.74rem;
    color: var(--muted);
  }

  .header-controls {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--card-bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }

  .icon-btn:hover {
    border-color: var(--accent);
  }

  .intro {
    margin-bottom: 0.9rem;
  }

  h1 {
    margin: 0 0 0.2rem;
    font-size: 1.55rem;
    letter-spacing: -0.02em;
  }

  .tagline {
    margin: 0;
    font-size: 0.88rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .tz-inline {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .tz-chip {
    font-size: 0.74rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--card-bg);
    color: var(--fg);
    font-variant-numeric: tabular-nums;
  }

  .hero-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: 0.6rem;
    margin-bottom: 1rem;
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1.55fr) minmax(18rem, 1fr);
    gap: 1rem;
    align-items: start;
    margin-bottom: 1.25rem;
  }

  .map-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 20rem;
    border: 1px solid var(--border);
    border-radius: 0.85rem;
    background: var(--card-bg);
    color: var(--muted);
    font-size: 0.9rem;
  }

  .nav-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.85rem;
  }

  .tablist {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    overflow-x: auto;
    padding-bottom: 0.2rem;
    max-width: 100%;
  }

  .tab {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.42rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--card-bg);
    color: var(--muted);
    font: inherit;
    font-size: 0.82rem;
    white-space: nowrap;
    cursor: pointer;
  }

  .tab:hover {
    color: var(--fg);
    border-color: var(--accent);
  }

  .tab.active {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
    font-weight: 600;
  }

  .search-box {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.36rem 0.65rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--card-bg);
    color: var(--muted);
    flex: 0 1 14rem;
  }

  .search-box input {
    border: 0;
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 0.82rem;
    width: 100%;
    outline: none;
  }

  .content-gate {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.85rem;
    padding: 0.65rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 0.65rem;
    background: var(--card-bg);
    font-size: 0.84rem;
    color: var(--muted);
  }

  .content-gate p {
    margin: 0;
    line-height: 1.4;
  }

  .gate-btn {
    padding: 0.36rem 0.72rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: transparent;
    color: var(--fg);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  .gate-btn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13.5rem, 1fr));
    gap: 0.7rem;
  }

  .loading,
  .empty-state {
    padding: 1.5rem 0;
  }

  .site-footer {
    border-top: 1px solid var(--border);
    margin-top: 2rem;
    padding: 1.1rem 1rem 1.8rem;
    font-size: 0.78rem;
  }

  .footer-inner {
    max-width: 82rem;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .footer-inner p {
    margin: 0;
    line-height: 1.45;
  }

  .site-footer a,
  .link-btn {
    color: var(--accent);
    text-decoration: none;
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
  }

  .site-footer a:hover,
  .link-btn:hover {
    text-decoration: underline;
  }

  @media (max-width: 900px) {
    .workspace {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 600px) {
    .btn-text {
      display: none;
    }

    .grid {
      grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    }

    .hero-strip {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>

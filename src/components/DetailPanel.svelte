<script lang="ts">
  import type { Activity, ActivityTick, Model } from "../lib/model";
  import { fmtBig, fmtPct, fmtPersonHours, fmtRate, fmtSignedRate } from "../lib/format";
  import { en } from "../lib/i18n";
  import Icon from "./Icon.svelte";
  import Sparkline from "./Sparkline.svelte";

  let {
    model,
    activity,
    value,
    worldValue,
    utcMs,
    selectedIso3,
    top10,
    onSelectCountry,
    onCopyLink,
  }: {
    model: Model;
    activity: Activity;
    value: ActivityTick | undefined;
    worldValue: ActivityTick | undefined;
    utcMs: number;
    selectedIso3: string | null;
    top10: { iso3: string; name: string; value: number; share: number }[];
    onSelectCountry: (iso3: string) => void;
    onCopyLink: () => Promise<boolean> | boolean;
  } = $props();

  const d = en;
  let copied = $state(false);

  let selectedCountryName = $derived(
    selectedIso3
      ? (model.regions.find((r) => r.iso3 === selectedIso3)?.name ?? selectedIso3)
      : null,
  );

  let countryRateNote = $derived(
    selectedIso3 ? model.countryRateInfo(activity.id, selectedIso3) : null,
  );

  let sparkData = $derived.by(() => {
    if (activity.scope === "global" || activity.covariate === "solar") return null;
    const curve = model.curveFor(activity.id, selectedIso3 ?? "_default");
    let isFlat = true;
    for (let i = 0; i < 24; i++) {
      if (
        Math.abs((curve.weekday[i] ?? 1) - 1) > 0.02 ||
        Math.abs((curve.weekend[i] ?? 1) - 1) > 0.02
      ) {
        isFlat = false;
        break;
      }
    }
    if (isFlat && activity.weekendScale === 1) return null;
    let nowHour: number | null = null;
    let isWeekendNow = false;
    let caption = d.localDayCaption;
    if (selectedIso3 && value) {
      const region = model.regions.find((r) => r.iso3 === selectedIso3);
      if (region) {
        const info = model.localInfo(new Date(utcMs), region.tzid);
        nowHour = info.hour;
        isWeekendNow = info.isWeekend;
        caption = `Local time in ${region.name} (${region.tzid.replace(/_/g, " ")})`;
      }
    }
    return { curve, nowHour, isWeekendNow, caption };
  });

  let shareOfWorld = $derived.by(() => {
    if (!selectedIso3 || !value || !worldValue) return null;
    if (activity.scope === "global") return null;
    if (activity.kind === "state") {
      if (!worldValue.stock || !value.stock) return null;
      return value.stock / worldValue.stock;
    }
    if (!worldValue.rate || !value.rate) return null;
    return value.rate / worldValue.rate;
  });

  let uncertaintyText = $derived.by(() => {
    if (!value) return null;
    const [lo, hi] = activity.uncertaintyRange;
    if (activity.kind === "observation" && value.stock !== null) {
      return `${(value.stock * lo).toFixed(1)}–${(value.stock * hi).toFixed(1)} ${activity.unit}`;
    }
    if (
      (activity.displayMode === "rate-only" || activity.displayMode === "rate") &&
      value.rate !== null
    ) {
      return `${fmtRate(value.rate * lo)} – ${fmtRate(value.rate * hi)} ${activity.unit}/s`;
    }
    if (value.stock !== null) {
      return `${fmtBig(value.stock * lo)} – ${fmtBig(value.stock * hi)} ${activity.unit}`;
    }
    return null;
  });

  let dayBasisLabel = $derived(
    value?.dayBasis === "utc-day"
      ? d.sinceUtcMidnight
      : value?.dayBasis === "static"
        ? `${d.observedPrefix} ${value.observedDate ?? ""}`
        : d.sinceLocalMidnight,
  );

  async function handleCopy() {
    const ok = await onCopyLink();
    if (ok) {
      copied = true;
      setTimeout(() => (copied = false), 1800);
    }
  }
</script>

<aside class="detail-panel" aria-label="Details for {activity.label}">
  <header class="dp-head">
    <div>
      <div class="dp-kicker">
        <Icon name={activity.group} size={14} />
        <span>{d.groupTitles[activity.group] ?? activity.group}</span>
      </div>
      <h2>{activity.label}</h2>
    </div>
    <button class="copy-btn" onclick={handleCopy}>
      <Icon name="link" size={14} />
      {copied ? d.copiedLink : d.copyLink}
    </button>
  </header>

  <div class="badges">
    <span class="pill est">{d.estimationLabels[activity.estimationType]}</span>
    <span class="pill conf-{activity.confidence.toLowerCase()}">
      Grade {activity.confidence}: {d.confidenceLabels[activity.confidence]}
    </span>
    {#if activity.exploratory}
      <span class="pill warn">{d.exploratoryBadge}</span>
    {/if}
  </div>

  {#if value}
    <div class="metrics">
      {#if activity.kind === "observation"}
        <div class="metric-box">
          <span class="m-label">Latest observation</span>
          <span class="m-val"
            >{value.stock !== null ? value.stock.toFixed(2) : "—"} {activity.unit}</span
          >
          <span class="m-sub">{dayBasisLabel}</span>
        </div>
      {:else if activity.kind === "state"}
        <div class="metric-box">
          <span class="m-label">{d.rightNow}</span>
          <span class="m-val">{value.stock !== null ? fmtBig(value.stock) : "—"}</span>
          <span class="m-sub">
            {activity.unit}{#if value.netChangePerSec !== null}
              · {fmtSignedRate(value.netChangePerSec)} {d.netChange}{/if}
          </span>
        </div>
        <div class="metric-box">
          <span class="m-label">Cumulative {d.today}</span>
          <span class="m-val"
            >{value.soFarToday !== null ? fmtPersonHours(value.soFarToday) : "—"}</span
          >
          <span class="m-sub">{dayBasisLabel}</span>
        </div>
      {:else}
        <div class="metric-box">
          <span class="m-label">Rate</span>
          <span class="m-val">{value.rate !== null ? fmtRate(value.rate) : "—"} {d.perSec}</span>
          <span class="m-sub">{activity.unit}/s</span>
        </div>
        <div class="metric-box">
          <span class="m-label">Cumulative {d.today}</span>
          <span class="m-val">{value.soFarToday !== null ? fmtBig(value.soFarToday) : "—"}</span>
          <span class="m-sub">{activity.unit} · {dayBasisLabel}</span>
        </div>
        {#if value.stock !== null}
          <div class="metric-box">
            <span class="m-label">Active {d.rightNow}</span>
            <span class="m-val">{fmtBig(value.stock)}</span>
            <span class="m-sub">{activity.unit} (~{Math.round(activity.durationSec)} s avg)</span>
          </div>
        {/if}
      {/if}
    </div>
  {/if}

  {#if shareOfWorld !== null && selectedCountryName}
    <p class="share-note">
      <strong>{selectedCountryName}</strong> accounts for <strong>{fmtPct(shareOfWorld)}</strong> of the
      global total.
    </p>
  {/if}

  {#if uncertaintyText}
    <p class="meta-line">
      <span class="muted">{d.uncertaintyRange}:</span>
      <strong>{uncertaintyText}</strong>
    </p>
  {/if}

  {#if countryRateNote && selectedCountryName}
    <p class="meta-line">
      <span class="muted">{d.countryCovariate} ({selectedCountryName}):</span>
      <strong>{countryRateNote.label} = {countryRateNote.value}</strong>
      {#if countryRateNote.year}
        ({countryRateNote.year}){/if}
      {#if countryRateNote.fallbackFrom}
        <span class="muted"> · {d.fallbackNote} {countryRateNote.fallbackFrom}</span>
      {/if}
    </p>
  {/if}

  {#if sparkData}
    <Sparkline
      curve={sparkData.curve}
      weekendScale={activity.weekendScale}
      nowHour={sparkData.nowHour}
      isWeekendNow={sparkData.isWeekendNow}
      caption={sparkData.caption}
    />
  {:else if activity.covariate === "solar"}
    <p class="meta-line muted">{d.daylightCaption}</p>
  {/if}

  <div class="section">
    <h3>{d.assumptions}</h3>
    <p>{activity.explanation}</p>
    <code class="formula">{activity.formula}</code>
  </div>

  {#if top10.length > 0 && activity.scope !== "global"}
    <div class="section">
      <h3>{d.top10}</h3>
      <ol class="top-list">
        {#each top10 as item (item.iso3)}
          <li>
            <button
              class="country-link"
              class:active={item.iso3 === selectedIso3}
              onclick={() => onSelectCountry(item.iso3)}
            >
              <span>{item.name}</span>
              <span class="mono">
                {activity.kind === "state" ? fmtBig(item.value) : `${fmtRate(item.value)}/s`}
              </span>
            </button>
          </li>
        {/each}
      </ol>
    </div>
  {/if}

  <div class="section">
    <h3>{d.sources}</h3>
    <ul class="src-list">
      {#each activity.sources as s (s.url)}
        <li>
          <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
          {#if s.year}<span class="muted"> ({s.year})</span>{/if}
        </li>
      {/each}
    </ul>
  </div>
</aside>

<style>
  .detail-panel {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 0.85rem;
    padding: 1rem;
    min-width: 0;
  }

  .dp-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
  }

  .dp-kicker {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.75rem;
    color: var(--accent);
    font-weight: 600;
    margin-bottom: 0.15rem;
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
    line-height: 1.2;
  }

  h3 {
    margin: 0 0 0.3rem;
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }

  .copy-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.32rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.45rem;
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
    flex-shrink: 0;
  }

  .copy-btn:hover {
    border-color: var(--accent);
  }

  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .pill {
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--muted);
  }

  .pill.conf-a {
    color: var(--conf-a);
    border-color: var(--conf-a);
  }

  .pill.conf-b {
    color: var(--conf-b);
    border-color: var(--conf-b);
  }

  .pill.conf-c,
  .pill.warn {
    color: var(--conf-c);
    border-color: var(--conf-c);
  }

  .metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.5rem;
  }

  .metric-box {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.55rem 0.65rem;
    border-radius: 0.5rem;
    background: var(--bg);
    border: 1px solid var(--border);
  }

  .m-label {
    font-size: 0.7rem;
    color: var(--muted);
  }

  .m-val {
    font-size: 1.05rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .m-sub {
    font-size: 0.68rem;
    color: var(--muted);
  }

  .share-note,
  .meta-line {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .section p {
    margin: 0 0 0.45rem;
    font-size: 0.82rem;
    line-height: 1.45;
  }

  .formula {
    display: block;
    padding: 0.45rem 0.6rem;
    border-radius: 0.4rem;
    background: var(--bg);
    border: 1px solid var(--border);
    color: var(--accent);
    font-size: 0.74rem;
    word-break: break-word;
  }

  .top-list {
    margin: 0;
    padding-left: 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .country-link {
    display: flex;
    justify-content: space-between;
    width: 100%;
    padding: 0.22rem 0.4rem;
    border: 0;
    border-radius: 0.3rem;
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;
    text-align: left;
  }

  .country-link:hover,
  .country-link.active {
    background: var(--hover-bg);
    color: var(--accent);
  }

  .mono {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .src-list {
    margin: 0;
    padding-left: 1.1rem;
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .src-list a {
    color: var(--accent);
    text-decoration: none;
  }

  .src-list a:hover {
    text-decoration: underline;
  }
</style>

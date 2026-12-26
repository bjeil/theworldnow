<script lang="ts">
  import type { Activity, ActivityTick } from "../lib/model";
  import { fmtBig, fmtPct, fmtPersonHours, fmtRate, fmtSignedRate } from "../lib/format";
  import { en } from "../lib/i18n";
  import Icon from "./Icon.svelte";

  let {
    activity,
    value,
    population,
    share,
    selected,
    compact = false,
    onSelect,
  }: {
    activity: Activity;
    value: ActivityTick | undefined;
    population: number;
    share: number | null;
    selected: boolean;
    compact?: boolean;
    onSelect: () => void;
  } = $props();

  const d = en;

  let primaryText = $derived.by(() => {
    if (!value) return "—";
    if (activity.kind === "observation") {
      return value.stock !== null ? `${value.stock.toFixed(2)}` : "—";
    }
    if (activity.displayMode === "rate-only" || activity.displayMode === "rate") {
      return value.rate !== null ? `${fmtRate(value.rate)}` : "—";
    }
    return value.stock !== null ? fmtBig(value.stock) : "—";
  });

  let primaryUnit = $derived.by(() => {
    if (activity.kind === "observation") return activity.unit;
    if (activity.displayMode === "rate-only" || activity.displayMode === "rate") {
      return `${activity.unit}/s`;
    }
    return activity.unit;
  });

  let secondaryText = $derived.by(() => {
    if (!value) return "";
    if (activity.kind === "observation") {
      return `${d.observedPrefix} ${value.observedDate ?? ""}`;
    }
    if (activity.kind === "state") {
      const pct = population > 0 && value.stock !== null ? fmtPct(value.stock / population) : null;
      const parts: string[] = [];
      if (pct) parts.push(`${pct} ${d.ofPop}`);
      if (value.netChangePerSec !== null && !compact) {
        parts.push(`${fmtSignedRate(value.netChangePerSec)}`);
      }
      if (!compact && value.soFarToday !== null) {
        parts.push(`${fmtPersonHours(value.soFarToday)} ${d.today}`);
      }
      return parts.join(" · ");
    }
    const parts: string[] = [];
    if (activity.displayMode === "rate" && value.stock !== null && !compact) {
      parts.push(`${fmtBig(value.stock)} ${d.rightNow}`);
    }
    if (value.soFarToday !== null) {
      parts.push(`${fmtBig(value.soFarToday)} ${d.today}`);
    }
    if (share !== null && !compact) {
      parts.push(`${fmtPct(share)} ${d.ofWorld}`);
    }
    return parts.join(" · ");
  });
</script>

<button
  class="card"
  class:selected
  class:compact
  data-group={activity.group}
  aria-pressed={selected}
  onclick={onSelect}
>
  <div class="card-head">
    <span class="label-wrap">
      <span class="icon-dot"><Icon name={activity.group} size={compact ? 14 : 15} /></span>
      <span class="label">{activity.label}</span>
    </span>
    {#if !compact}
      <span
        class="conf conf-{activity.confidence.toLowerCase()}"
        title="{d.estimationLabels[activity.estimationType]} · {d.confidenceLabels[
          activity.confidence
        ]}"
      >
        {activity.kind === "observation" ? "OBS" : activity.confidence}
      </span>
    {/if}
  </div>
  <div class="primary-row">
    <span class="primary">{primaryText}</span>
    <span class="unit">{primaryUnit}</span>
  </div>
  <div class="secondary">{secondaryText}</div>
</button>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: 100%;
    padding: 0.85rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 0.75rem;
    background: var(--card-bg);
    color: var(--fg);
    text-align: left;
    cursor: pointer;
    font: inherit;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }

  .card.compact {
    padding: 0.65rem 0.8rem;
    gap: 0.2rem;
  }

  .card:hover {
    border-color: var(--accent);
    background: var(--hover-bg);
  }

  .card.selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .label-wrap {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }

  .icon-dot {
    color: var(--accent);
    display: inline-flex;
    flex-shrink: 0;
  }

  .label {
    color: var(--muted);
    font-size: 0.8rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .conf {
    font-size: 0.66rem;
    font-weight: 700;
    padding: 0.1rem 0.34rem;
    border-radius: 0.3rem;
    border: 1px solid var(--border);
    color: var(--muted);
    flex-shrink: 0;
    letter-spacing: 0.02em;
  }

  .conf-a {
    color: var(--conf-a);
    border-color: var(--conf-a);
  }

  .conf-b {
    color: var(--conf-b);
    border-color: var(--conf-b);
  }

  .conf-c {
    color: var(--conf-c);
    border-color: var(--conf-c);
  }

  .primary-row {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .primary {
    font-size: 1.45rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.02em;
    line-height: 1.15;
  }

  .card.compact .primary {
    font-size: 1.25rem;
  }

  .unit {
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 500;
  }

  .secondary {
    color: var(--muted);
    font-size: 0.74rem;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
  }
</style>

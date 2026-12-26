<script lang="ts">
  import type { DayCurve } from "../lib/model";
  import { en } from "../lib/i18n";

  let {
    curve,
    weekendScale = 1,
    nowHour = null,
    isWeekendNow = false,
    caption,
  }: {
    curve: DayCurve;
    weekendScale?: number;
    nowHour?: number | null;
    isWeekendNow?: boolean;
    caption?: string;
  } = $props();

  const W = 280;
  const H = 86;
  const PAD_L = 10;
  const PAD_R = 10;
  const PAD_T = 10;
  const PAD_B = 20;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const d = en;

  let wdScale = $derived(weekendScale === 1 ? 1 : (7 - 2 * weekendScale) / 5);
  let weScale = $derived(weekendScale === 1 ? 1 : weekendScale);

  let maxY = $derived.by(() => {
    let m = 0.01;
    for (let i = 0; i < 24; i++) {
      m = Math.max(m, (curve.weekday[i] ?? 0) * wdScale, (curve.weekend[i] ?? 0) * weScale);
    }
    return m * 1.1;
  });

  function toPoints(values: number[], scale: number): string {
    const pts: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const v = (values[i % 24] ?? 0) * scale;
      const x = PAD_L + (i / 24) * plotW;
      const y = PAD_T + plotH - (v / maxY) * plotH;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(" ");
  }

  let wdPoints = $derived(toPoints(curve.weekday, wdScale));
  let wePoints = $derived(toPoints(curve.weekend, weScale));
  let hasWeekendDiff = $derived.by(() => {
    if (weekendScale !== 1) return true;
    for (let i = 0; i < 24; i++) {
      if (Math.abs((curve.weekday[i] ?? 0) - (curve.weekend[i] ?? 0)) > 0.02) return true;
    }
    return false;
  });

  let nowX = $derived(
    nowHour !== null ? PAD_L + (Math.min(24, Math.max(0, nowHour)) / 24) * plotW : null,
  );
  const ticks = [0, 6, 12, 18, 24];
</script>

<figure class="spark">
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="24-hour local-day activity profile">
    {#each ticks as h (h)}
      {@const tx = PAD_L + (h / 24) * plotW}
      <line x1={tx} y1={PAD_T} x2={tx} y2={PAD_T + plotH} class="gridline" />
      <text
        x={tx}
        y={H - 4}
        text-anchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}
        class="tick"
      >
        {String(h).padStart(2, "0")}h
      </text>
    {/each}
    <polyline points={wdPoints} class="line wd" />
    {#if hasWeekendDiff}
      <polyline points={wePoints} class="line we" />
    {/if}
    {#if nowX !== null}
      <line x1={nowX} y1={PAD_T - 2} x2={nowX} y2={PAD_T + plotH} class="now-line" />
      <circle cx={nowX} cy={PAD_T} r="3" class="now-dot" />
    {/if}
  </svg>
  <figcaption>
    <span class="legend">
      <span class="swatch wd"></span>{d.weekdayLegend}
      {#if hasWeekendDiff}
        <span class="swatch we"></span>{d.weekendLegend}
      {/if}
      {#if nowX !== null}
        <span class="swatch now"></span>Now ({isWeekendNow ? d.weekendLegend : d.weekdayLegend})
      {/if}
    </span>
    {#if caption}
      <span class="cap muted">{caption}</span>
    {/if}
  </figcaption>
</figure>

<style>
  .spark {
    margin: 0;
    padding: 0.55rem 0.65rem;
    border-radius: 0.5rem;
    background: var(--bg);
    border: 1px solid var(--border);
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
  }

  .gridline {
    stroke: var(--border);
    stroke-width: 0.6;
  }

  .tick {
    fill: var(--muted);
    font-size: 9px;
    font-variant-numeric: tabular-nums;
  }

  .line {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .line.wd {
    stroke: var(--accent);
  }

  .line.we {
    stroke: var(--accent-warm);
    stroke-dasharray: 4 3;
    stroke-width: 1.6;
  }

  .now-line {
    stroke: var(--fg);
    stroke-width: 1.2;
    stroke-dasharray: 2 2;
  }

  .now-dot {
    fill: var(--fg);
  }

  figcaption {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    margin-top: 0.25rem;
    font-size: 0.72rem;
  }

  .legend {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    color: var(--fg);
  }

  .swatch {
    display: inline-block;
    width: 0.85rem;
    height: 2px;
    border-radius: 1px;
  }

  .swatch.wd {
    background: var(--accent);
  }

  .swatch.we {
    border-top: 2px dashed var(--accent-warm);
  }

  .swatch.now {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--fg);
  }
</style>

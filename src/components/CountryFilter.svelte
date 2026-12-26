<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { model, selectedIso3 } from "../lib/store";
  import { en } from "../lib/i18n";

  let query = $state("");
  let open = $state(false);
  let rootEl: HTMLDivElement;

  const d = en;

  let countries = $derived.by(() => {
    const map = new SvelteMap<string, { iso3: string; name: string; pop: number }>();
    for (const r of $model?.regions ?? []) {
      const prev = map.get(r.iso3);
      if (prev) prev.pop += r.pop;
      else map.set(r.iso3, { iso3: r.iso3, name: r.name, pop: r.pop });
    }
    return [...map.values()].filter((c) => c.pop > 0).sort((a, b) => a.name.localeCompare(b.name));
  });

  let q = $derived(query.trim().toLowerCase());
  let filtered = $derived(
    q
      ? countries.filter(
          (c) => c.name.toLowerCase().includes(q) || c.iso3.toLowerCase().includes(q),
        )
      : countries,
  );

  let selectedName = $derived(
    $selectedIso3
      ? (countries.find((c) => c.iso3 === $selectedIso3)?.name ?? $selectedIso3)
      : d.world,
  );

  function pick(iso3: string | null) {
    selectedIso3.set(iso3);
    query = "";
    open = false;
  }

  function handleDocClick(e: MouseEvent) {
    if (open && rootEl && !rootEl.contains(e.target as Node)) {
      open = false;
    }
  }

  function handleDocKey(e: KeyboardEvent) {
    if (open && e.key === "Escape") {
      open = false;
    }
  }

  onMount(() => {
    document.addEventListener("click", handleDocClick);
    document.addEventListener("keydown", handleDocKey);
  });

  onDestroy(() => {
    if (typeof document !== "undefined") {
      document.removeEventListener("click", handleDocClick);
      document.removeEventListener("keydown", handleDocKey);
    }
  });
</script>

<div class="filter" bind:this={rootEl}>
  <button
    class="toggle"
    aria-expanded={open}
    aria-haspopup="listbox"
    aria-label="Filter by country: {selectedName}"
    onclick={() => (open = !open)}
  >
    {selectedName} ▾
  </button>
  {#if $selectedIso3}
    <button
      class="reset"
      onclick={() => pick(null)}
      aria-label={d.resetToWorld}
      title={d.resetToWorld}
    >
      ×
    </button>
  {/if}
  {#if open}
    <div class="panel">
      <input
        type="search"
        placeholder={d.searchCountry}
        bind:value={query}
        aria-label={d.searchCountry}
        onkeydown={(e) => e.key === "Escape" && (open = false)}
      />
      <ul role="listbox" aria-label="Countries">
        <li role="option" aria-selected={$selectedIso3 === null}>
          <button onclick={() => pick(null)}>{d.world}</button>
        </li>
        {#each filtered.slice(0, 60) as c (c.iso3)}
          <li role="option" aria-selected={$selectedIso3 === c.iso3}>
            <button onclick={() => pick(c.iso3)}>{c.name} ({c.iso3})</button>
          </li>
        {/each}
        {#if filtered.length === 0}
          <li class="empty">{d.noMatch}</li>
        {/if}
      </ul>
    </div>
  {/if}
</div>

<style>
  .filter {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .toggle,
  .reset {
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--card-bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .reset {
    padding: 0.4rem 0.55rem;
    color: var(--muted);
  }

  .toggle:hover,
  .reset:hover {
    border-color: var(--accent);
    color: var(--fg);
  }

  .panel {
    position: absolute;
    z-index: 1100;
    top: calc(100% + 0.3rem);
    right: 0;
    width: 18rem;
    max-width: calc(100vw - 2rem);
    max-height: 20rem;
    overflow: auto;
    border: 1px solid var(--accent);
    border-radius: 0.5rem;
    background: var(--popover-bg);
    padding: 0.5rem;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  }

  input {
    width: 100%;
    padding: 0.4rem 0.6rem;
    margin-bottom: 0.4rem;
    border: 1px solid var(--border);
    border-radius: 0.4rem;
    background: var(--card-bg);
    color: var(--fg);
    font: inherit;
    font-size: 0.85rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li button {
    width: 100%;
    text-align: left;
    padding: 0.35rem 0.5rem;
    border: 0;
    border-radius: 0.3rem;
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }

  li button:hover {
    background: var(--hover-bg);
  }

  .empty {
    color: var(--muted);
    padding: 0.35rem 0.5rem;
    font-size: 0.82rem;
  }
</style>

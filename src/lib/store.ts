import { get, writable } from "svelte/store";
import { ADULT_STORAGE_KEY } from "./contentPolicy";
import { createModel, loadModelData, type Model, type ModelData, type TickResult } from "./model";

export const modelData = writable<ModelData | null>(null);
export const model = writable<Model | null>(null);
export const tickResult = writable<TickResult | null>(null);
export const worldResult = writable<TickResult | null>(null);
export const selectedIso3 = writable<string | null>(null);
export const selectedActivity = writable<string>("sleeping");
export const activeTab = writable<string>("overview");
/** Simulated UTC timestamp in ms when using the time explorer scrubber, or null for Live. */
export const simulatedUtc = writable<number | null>(null);

function initialShowAdult(): boolean {
  if (typeof localStorage !== "undefined") {
    return localStorage.getItem(ADULT_STORAGE_KEY) === "true";
  }
  return false;
}

export const showAdultContent = writable<boolean>(initialShowAdult());

showAdultContent.subscribe((enabled) => {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(ADULT_STORAGE_KEY, enabled ? "true" : "false");
  }
});

export type Theme = "dark" | "light";

function initialTheme(): Theme {
  if (typeof localStorage !== "undefined") {
    const saved = localStorage.getItem("theme");
    if (saved === "dark" || saved === "light") return saved;
  }
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return "dark";
}

export const theme = writable<Theme>(initialTheme());

theme.subscribe((t) => {
  if (typeof document !== "undefined") document.documentElement.dataset.theme = t;
  if (typeof localStorage !== "undefined") localStorage.setItem("theme", t);
});

let timer: ReturnType<typeof setInterval> | null = null;
let worker: Worker | null = null;
let unsubs: (() => void)[] = [];
let started = false;

export function requestTick(): void {
  const utc = get(simulatedUtc) ?? Date.now();
  const iso3 = get(selectedIso3);
  const actId = get(selectedActivity);
  if (worker) {
    worker.postMessage({ type: "tick", utc, selectedIso3: iso3, detailActivityId: actId });
    return;
  }
  const m = get(model);
  if (m) {
    const { world, result } = m.tickPair(new Date(utc), iso3);
    worldResult.set(world);
    tickResult.set(result);
  }
}

export async function start(): Promise<void> {
  if (started) return;
  started = true;
  const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href).href;

  unsubs = [
    selectedIso3.subscribe(() => {
      if (started) requestTick();
    }),
    selectedActivity.subscribe(() => {
      if (started) requestTick();
    }),
    simulatedUtc.subscribe(() => {
      if (started) requestTick();
    }),
  ];

  if (typeof Worker !== "undefined") {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === "ready") {
        const data: ModelData = {
          regions: msg.regions,
          activities: msg.activities,
          curves: msg.curves,
          countryRates: msg.countryRates,
          indicators: msg.indicators,
          meta: msg.meta,
        };
        modelData.set(data);
        model.set(createModel(data));
        requestTick();
      } else if (msg.type === "tick") {
        worldResult.set(msg.world);
        tickResult.set(msg.result);
      }
    };
    worker.postMessage({ type: "init", baseUrl });
    timer = setInterval(() => {
      if (get(simulatedUtc) === null) requestTick();
    }, 1000);
    return;
  }

  const data = await loadModelData(baseUrl);
  modelData.set(data);
  model.set(createModel(data));
  requestTick();
  timer = setInterval(() => {
    if (get(simulatedUtc) === null) requestTick();
  }, 1000);
}

export function stop(): void {
  started = false;
  if (timer !== null) clearInterval(timer);
  timer = null;
  for (const u of unsubs) u();
  unsubs = [];
  worker?.terminate();
  worker = null;
}

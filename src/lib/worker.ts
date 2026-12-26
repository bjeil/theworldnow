import { createModel, type Model, type ModelData, type TickResult } from "./model";

let model: Model | null = null;

interface InitMessage {
  type: "init";
  baseUrl: string;
}

interface TickMessage {
  type: "tick";
  utc: number;
  selectedIso3: string | null;
  detailActivityId: string | null;
}

const ctx = self as unknown as Worker;

function compactTick(res: TickResult, keepByCountryFor: string | null): TickResult {
  const activities: TickResult["activities"] = {};
  for (const [id, tick] of Object.entries(res.activities)) {
    activities[id] = id === keepByCountryFor ? tick : { ...tick, byCountry: {} };
  }
  return { ...res, activities };
}

ctx.onmessage = async (e: MessageEvent<InitMessage | TickMessage>) => {
  const msg = e.data;
  if (msg.type === "init") {
    const [regions, activities, curves, countryRates, indicators, meta] = await Promise.all([
      fetch(`${msg.baseUrl}data/regions.json`).then((r) => r.json()),
      fetch(`${msg.baseUrl}data/activities.json`).then((r) => r.json()),
      fetch(`${msg.baseUrl}data/curves.json`).then((r) => r.json()),
      fetch(`${msg.baseUrl}data/country_rates.json`).then((r) => r.json()),
      fetch(`${msg.baseUrl}data/indicators.json`).then((r) => r.json()),
      fetch(`${msg.baseUrl}data/meta.json`).then((r) => r.json()),
    ]);
    const data: ModelData = { regions, activities, curves, countryRates, indicators, meta };
    model = createModel(data);
    ctx.postMessage({ type: "ready", ...data });
    const utc = new Date();
    const { world, result } = model.tickPair(utc, null);
    ctx.postMessage({
      type: "tick",
      world: compactTick(world, "sleeping"),
      result: compactTick(result, null),
    });
  } else if (msg.type === "tick" && model) {
    const utc = new Date(msg.utc);
    const keepId = msg.detailActivityId ?? "sleeping";
    const { world, result } = model.tickPair(utc, msg.selectedIso3);
    ctx.postMessage({
      type: "tick",
      world: compactTick(world, keepId),
      result: compactTick(result, null),
    });
  }
};

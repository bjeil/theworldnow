import { describe, expect, it } from "vitest";
import { createModel, type ModelData } from "./model";
import regions from "../../public/data/regions.json";
import activities from "../../public/data/activities.json";
import curves from "../../public/data/curves.json";
import countryRates from "../../public/data/country_rates.json";
import indicators from "../../public/data/indicators.json";
import meta from "../../public/data/meta.json";

describe("performance budget", () => {
  it("single-pass tickPair over all cleaned regions x activities stays well under 50 ms", () => {
    const m = createModel({
      regions: regions as ModelData["regions"],
      activities: activities as ModelData["activities"],
      curves: curves as ModelData["curves"],
      countryRates: countryRates as ModelData["countryRates"],
      indicators: indicators as ModelData["indicators"],
      meta: meta as ModelData["meta"],
    });
    const n = 50;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      m.tickPair(new Date(Date.now() + i * 1000), i % 2 === 0 ? "USA" : null);
    }
    const avg = (performance.now() - t0) / n;
    console.log(
      `avg tickPair with full cleaned dataset (${regions.length} regions): ${avg.toFixed(2)} ms over ${n} ticks`,
    );
    expect(avg).toBeLessThan(50);
  });
});

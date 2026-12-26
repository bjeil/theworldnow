import { describe, expect, it } from "vitest";
import { featureToIso3, scaleValue, sequentialColor } from "./geoJoin";
import atlas from "world-atlas/countries-50m.json";
import regions from "../../public/data/regions.json";

describe("geoJoin", () => {
  it("joins all 240 model countries to world-atlas 50m features", () => {
    const geoms = (
      atlas as unknown as {
        objects: { countries: { geometries: { id?: string; properties?: { name?: string } }[] } };
      }
    ).objects.countries.geometries;
    const joined = new Set<string>();
    for (const g of geoms) {
      const iso3 = featureToIso3(g);
      if (iso3) joined.add(iso3);
    }
    const modelIsos = new Set(regions.map((r) => r.iso3));
    const missing = [...modelIsos].filter((iso) => !joined.has(iso)).sort();
    // Tuvalu (TUV) is omitted from Natural Earth 50m / world-atlas geometry due to atoll size;
    // WorldMap renders a clickable fallback centroid marker for it.
    expect(missing).toEqual(["TUV"]);
  });

  it("maps China, small countries, and unnumbered territories accurately", () => {
    expect(featureToIso3({ id: "156", properties: { name: "China" } })).toBe("CHN");
    expect(featureToIso3({ id: "702", properties: { name: "Singapore" } })).toBe("SGP");
    expect(featureToIso3({ id: "442", properties: { name: "Luxembourg" } })).toBe("LUX");
    expect(featureToIso3({ id: "336", properties: { name: "Vatican" } })).toBe("VAT");
    expect(featureToIso3({ id: undefined, properties: { name: "Kosovo" } })).toBe("KOS");
    expect(featureToIso3({ id: undefined, properties: { name: "Somaliland" } })).toBe("SOL");
    expect(featureToIso3({ id: undefined, properties: { name: "N. Cyprus" } })).toBe("CYN");
    expect(featureToIso3({ id: undefined, properties: { name: "Unknown Island" } })).toBeNull();
  });

  it("scales normalized and absolute values into [0, 1] and emits rgb colors", () => {
    expect(scaleValue(0.5, 0, 1, "normalized")).toBeCloseTo(0.5);
    expect(scaleValue(100, 1, 10000, "absolute")).toBeCloseTo(0.5);
    expect(sequentialColor(0, "dark")).toMatch(/^rgb\(/);
    expect(sequentialColor(1, "light")).toMatch(/^rgb\(/);
  });
});

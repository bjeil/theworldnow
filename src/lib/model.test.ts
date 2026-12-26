import { describe, expect, it } from "vitest";
import {
  createModel,
  integrateTrapezoid,
  interp,
  interpDay,
  localHour,
  popFor,
  scaleForDay,
  type ModelData,
} from "./model";
import regions from "../../test/fixtures/regions.sample.json";
import curves from "../../test/fixtures/curves.sample.json";
import fixtureRates from "../../test/fixtures/country_rates.sample.json";
import activities from "../../public/data/activities.json";
import realRegions from "../../public/data/regions.json";
import realCurves from "../../public/data/curves.json";
import realRates from "../../public/data/country_rates.json";
import realIndicators from "../../public/data/indicators.json";
import realMeta from "../../public/data/meta.json";

const fixtureData: ModelData = {
  regions: regions as ModelData["regions"],
  activities: activities as ModelData["activities"],
  curves: curves as ModelData["curves"],
  countryRates: fixtureRates as ModelData["countryRates"],
  indicators: realIndicators as ModelData["indicators"],
  meta: realMeta as ModelData["meta"],
};

const fullData: ModelData = {
  regions: realRegions as ModelData["regions"],
  activities: activities as ModelData["activities"],
  curves: realCurves as ModelData["curves"],
  countryRates: realRates as ModelData["countryRates"],
  indicators: realIndicators as ModelData["indicators"],
  meta: realMeta as ModelData["meta"],
};

describe("interp and interpDay", () => {
  it("interpolates linearly and wraps at 24", () => {
    const c = Array(24).fill(0);
    c[10] = 10;
    c[0] = 10;
    expect(interp(c, 10)).toBeCloseTo(10);
    expect(interp(c, 10.5)).toBeCloseTo(5);
    expect(interp(c, 23.5)).toBeCloseTo(5);
  });

  it("bridges Fri->Sat midnight continuously via neighbouring day curve", () => {
    const wd = Array(24).fill(2);
    const we = Array(24).fill(0.5);
    const at2359 = interpDay(wd, 1, we, 1, 23 + 59 / 60);
    const at0000 = interpDay(we, 1, we, 1, 0);
    expect(Math.abs(at2359 - at0000)).toBeLessThan(0.05);
  });

  it("preserves exact 7-day average with weekendScale", () => {
    const wdScale = scaleForDay(0.3, false);
    const weScale = scaleForDay(0.3, true);
    expect((5 * wdScale + 2 * weScale) / 7).toBeCloseTo(1.0, 10);
  });
});

describe("integrateTrapezoid", () => {
  it("matches exact integral of a linear ramp and has no hour-boundary jumps", () => {
    const c = Array.from({ length: 24 }, (_, i) => (i === 10 ? 4 : 1));
    const before = integrateTrapezoid(c, 1, c, 1, 10 - 1 / 3600);
    const after = integrateTrapezoid(c, 1, c, 1, 10 + 1 / 3600);
    expect(Math.abs(after - before)).toBeLessThan(0.01);
    const full = integrateTrapezoid(c, 1, c, 1, 24);
    expect(full).toBeCloseTo(27, 6);
  });

  it("handles clamping accurately across a crossing segment", () => {
    const c = Array(24).fill(0);
    c[0] = 0;
    c[1] = 2;
    // Linear from 0 to 2 over [0,1], clamped at 1: triangle [0,0.5] (area 0.25) + rect [0.5,1] (area 0.5)
    expect(integrateTrapezoid(c, 1, c, 1, 1, 1)).toBeCloseTo(0.75, 6);
  });
});

describe("localHour", () => {
  it("gives different local hours per timezone at the same UTC instant", () => {
    const utc = new Date("2025-06-15T12:00:00Z");
    const ny = localHour(utc, "America/New_York");
    const la = localHour(utc, "America/Los_Angeles");
    expect(ny.hour - la.hour).toBeCloseTo(3);
  });

  it("handles DST transitions via the IANA tz database", () => {
    const before = localHour(new Date("2025-03-08T12:00:00Z"), "America/New_York");
    const after = localHour(new Date("2025-03-10T12:00:00Z"), "America/New_York");
    expect(after.hour - before.hour).toBeCloseTo(1);
  });

  it("detects weekend vs weekday locally", () => {
    const sat = localHour(new Date("2025-06-14T12:00:00Z"), "Europe/Oslo");
    const mon = localHour(new Date("2025-06-16T12:00:00Z"), "Europe/Oslo");
    expect(sat.weekday === 0 || sat.weekday === 6).toBe(true);
    expect(mon.weekday >= 1 && mon.weekday <= 5).toBe(true);
  });
});

describe("popFor", () => {
  it("maps demographics to region populations", () => {
    const r = {
      iso3: "X",
      name: "X",
      tzid: "UTC",
      pop: 100,
      popM15plus: 40,
      popF15plus: 35,
      lon: 0,
      lat: 0,
    };
    expect(popFor(r, "all")).toBe(100);
    expect(popFor(r, "adults15plus")).toBe(75);
    expect(popFor(r, "male15plus")).toBe(40);
    expect(popFor(r, "female15plus")).toBe(35);
  });
});

describe("model continuity, semantics, and consistency", () => {
  const model = createModel(fixtureData);
  const full = createModel(fullData);

  it("has NO jump in soFarToday across hour boundaries (Oslo eating)", () => {
    const t0 = new Date("2025-06-16T09:59:59Z");
    const t1 = new Date("2025-06-16T10:00:01Z");
    const r0 = model.tick(t0, "NOR").activities["eating"]!.soFarToday!;
    const r1 = model.tick(t1, "NOR").activities["eating"]!.soFarToday!;
    const relJump = (r1 - r0) / Math.max(1, r0);
    expect(r1).toBeGreaterThanOrEqual(r0);
    expect(relJump).toBeLessThan(0.005);
  });

  it("is monotonic and smooth across DST spring-forward and fall-back days", () => {
    const nyOnly = createModel({
      ...fixtureData,
      regions: [
        {
          iso3: "USA",
          name: "United States",
          tzid: "America/New_York",
          pop: 140_000_000,
          popM15plus: 55_000_000,
          popF15plus: 57_000_000,
          lon: -74.0,
          lat: 40.7,
        },
      ],
    });
    // Spring-forward: America/New_York 2025-03-09 (23-hour local day, 05:00Z = 00:00 EST -> 23:00Z = 19:00 EDT)
    let prev = -1;
    for (let hh = 5; hh <= 23; hh++) {
      const val = nyOnly.tick(new Date(Date.UTC(2025, 2, 9, hh, 30, 0)), "USA").activities[
        "sleeping"
      ]!.soFarToday!;
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
    // Fall-back: America/New_York 2025-11-02 (25-hour local day, 04:00Z = 00:00 EDT -> 23:00Z = 18:00 EST)
    prev = -1;
    for (let hh = 4; hh <= 23; hh++) {
      const val = nyOnly.tick(new Date(Date.UTC(2025, 10, 2, hh, 30, 0)), "USA").activities[
        "sleeping"
      ]!.soFarToday!;
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });

  it("maintains exact awake + sleeping consistency for both stock and person-hours", () => {
    const norPop = fixtureData.regions
      .filter((r) => r.iso3 === "NOR")
      .reduce((s, r) => s + r.pop, 0);
    for (const hh of [0, 3, 9, 14, 21, 23]) {
      const utc = new Date(Date.UTC(2025, 5, 16, hh, 30, 0));
      const res = model.tick(utc, "NOR");
      const sleep = res.activities["sleeping"]!;
      const awake = res.activities["awake"]!;
      expect(sleep.stock! + awake.stock!).toBeCloseTo(norPop, 1);
      const localH = localHour(utc, "Europe/Oslo").hour;
      expect(sleep.soFarToday! + awake.soFarToday!).toBeCloseTo(norPop * localH, 0);
      expect(sleep.netChangePerSec!).toBeCloseTo(-awake.netChangePerSec!, 6);
    }
  });

  it("separates state, rate-only event, and observation semantics", () => {
    const res = full.tick(new Date("2025-06-16T12:00:00Z"));
    // States: no rate, person-hours unit
    const sleep = res.activities["sleeping"]!;
    expect(sleep.rate).toBeNull();
    expect(sleep.stock).toBeGreaterThan(0);
    expect(sleep.soFarTodayUnit).toBe("person-hours");
    expect(sleep.netChangePerSec).not.toBeNull();
    // Instantaneous events: no stock
    for (const id of ["breathing", "heartbeat", "blinking", "swallowing", "born", "died"]) {
      const t = res.activities[id]!;
      expect(t.stock).toBeNull();
      expect(t.rate).toBeGreaterThan(0);
    }
    // Observation: static observed value with observedDate
    const co2 = res.activities["atmospheric-co2"]!;
    expect(co2.stock).toBeGreaterThan(400);
    expect(co2.rate).toBeNull();
    expect(co2.soFarToday).toBeNull();
    expect(co2.dayBasis).toBe("static");
    expect(co2.observedDate).toMatch(/^\d{4}-\d{2}$/);
    // Global extrapolated emissions
    const emit = res.activities["co2-emissions"]!;
    expect(emit.dayBasis).toBe("utc-day");
    expect(emit.rate).toBeGreaterThan(1000);
    expect(emit.soFarToday).toBeCloseTo(emit.rate! * 12 * 3600, 1);
  });

  it("differentiates countries using sourced covariates (CBR, internet, employment)", () => {
    const utc = new Date("2025-06-16T12:00:00Z");
    const nga = full.tick(utc, "NGA");
    const jpn = full.tick(utc, "JPN");
    const ngaBirthRatePerCap = nga.activities["born"]!.rate! / nga.population;
    const jpnBirthRatePerCap = jpn.activities["born"]!.rate! / jpn.population;
    expect(ngaBirthRatePerCap).toBeGreaterThan(jpnBirthRatePerCap * 3);

    const nor = full.tick(utc, "NOR");
    const tcd = full.tick(utc, "TCD");
    expect(nor.activities["online"]!.stock! / nor.population).toBeGreaterThan(
      (tcd.activities["online"]!.stock! / tcd.population) * 3,
    );
  });

  it("matches weekday vs weekend scale for working", () => {
    // Compare Monday 10:00 UTC vs Saturday 10:00 UTC in Norway
    const mon = full.tick(new Date("2025-06-16T10:00:00Z"), "NOR").activities["working"]!.stock!;
    const sat = full.tick(new Date("2025-06-14T10:00:00Z"), "NOR").activities["working"]!.stock!;
    expect(mon).toBeGreaterThan(sat * 3);
  });

  it("satisfies evidence-based global plausibility bounds", () => {
    const res = full.tick(new Date("2026-06-16T12:00:00Z"));
    const pop = res.population;
    expect(res.activities["born"]!.rate!).toBeGreaterThan(3.5);
    expect(res.activities["born"]!.rate!).toBeLessThan(5.0);
    expect(res.activities["died"]!.rate!).toBeGreaterThan(1.5);
    expect(res.activities["died"]!.rate!).toBeLessThan(2.5);
    // At 12:00 UTC (evening Asia, midday Europe, morning Americas) sleeping is near its global trough;
    // across a full 24h weekday average, sleeping must equal ~8.1/24 (33.75%) of humanity.
    let sleepSum = 0;
    let onlineSum = 0;
    for (let hh = 0; hh < 24; hh++) {
      const hr = full.tick(new Date(Date.UTC(2026, 5, 16, hh, 0, 0)));
      const sl = hr.activities["sleeping"]!.stock!;
      expect(sl).toBeGreaterThan(pop * 0.06);
      expect(sl).toBeLessThan(pop * 0.7);
      sleepSum += sl;
      onlineSum += hr.activities["online"]!.stock!;
    }
    const meanSleepShare = sleepSum / 24 / pop;
    expect(meanSleepShare).toBeGreaterThan(0.3);
    expect(meanSleepShare).toBeLessThan(0.38);
    const meanOnline = onlineSum / 24;
    expect(meanOnline).toBeGreaterThan(1.0e9);
    expect(meanOnline).toBeLessThan(2.2e9);
    expect(res.activities["flying"]!.stock!).toBeGreaterThan(0.8e6);
    expect(res.activities["flying"]!.stock!).toBeLessThan(2.2e6);
    expect(res.activities["in-daylight"]!.stock!).toBeGreaterThan(pop * 0.3);
    expect(res.activities["in-daylight"]!.stock!).toBeLessThan(pop * 0.75);
    // Containment invariants
    expect(res.activities["scrolling-social"]!.stock!).toBeLessThanOrEqual(
      res.activities["online"]!.stock! + 1e-3,
    );
    expect(res.activities["online"]!.stock!).toBeLessThanOrEqual(
      res.activities["awake"]!.stock! + 1e-3,
    );
    expect(res.activities["dreaming"]!.stock!).toBeLessThanOrEqual(
      res.activities["sleeping"]!.stock! + 1e-3,
    );
    expect(res.activities["male-ejaculation"]!.rate!).toBeGreaterThan(
      res.activities["sex"]!.rate! * 1.2,
    );
  });

  it("tickPair matches standalone tick calls", () => {
    const utc = new Date("2025-06-16T12:00:00Z");
    const pair = full.tickPair(utc, "USA");
    const w = full.tick(utc, null);
    const u = full.tick(utc, "USA");
    expect(pair.world.activities["sleeping"]!.stock).toBeCloseTo(
      w.activities["sleeping"]!.stock!,
      5,
    );
    expect(pair.result.activities["born"]!.rate).toBeCloseTo(u.activities["born"]!.rate!, 8);
  });
});

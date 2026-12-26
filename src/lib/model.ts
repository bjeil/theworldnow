import { daylightFractionFromSubsolar, subsolarPoint, type SubsolarPoint } from "./solar";

export interface Region {
  iso3: string;
  name: string;
  tzid: string;
  pop: number;
  popM15plus: number;
  popF15plus: number;
  lon: number;
  lat: number;
}

export interface ActivitySource {
  title: string;
  url: string;
  year?: string;
  license?: string;
}

export type Demographic = "all" | "adults15plus" | "male15plus" | "female15plus";
export type ActivityScope = "regional" | "global";
export type ActivityKind = "event" | "state" | "observation";
export type DisplayMode = "stock" | "rate" | "rate-only" | "observation";
export type EstimationType = "modelled" | "extrapolated" | "observed";
export type Confidence = "A" | "B" | "C";
export type CovariateKey = "cbr" | "cdr" | "internet" | "employment" | "youth" | "solar" | null;
export type DayBasis = "local-midnight" | "utc-day" | "static";

export interface Activity {
  id: string;
  label: string;
  group: string;
  scope: ActivityScope;
  kind: ActivityKind;
  displayMode: DisplayMode;
  estimationType: EstimationType;
  confidence: Confidence;
  exploratory: boolean;
  uncertaintyRange: [number, number];
  weekendScale: number;
  covariate: CovariateKey;
  headline: boolean;
  nPerDay: number;
  demographic: Demographic;
  maxOf?: string | null;
  ratePrimary?: boolean;
  explanation?: string;
  durationSec: number;
  unit: string;
  sources: ActivitySource[];
  formula: string;
  estimate: boolean;
}

export interface DayCurve {
  weekday: number[];
  weekend: number[];
}

export type Curves = Record<string, Record<string, DayCurve>>;

export interface CountryRateEntry {
  cbr?: number;
  cbrYear?: number;
  cdr?: number;
  cdrYear?: number;
  internetPct?: number;
  internetYear?: number;
  employmentPct?: number;
  employmentYear?: number;
  pop0to14Pct?: number;
  pop0to14Year?: number;
  fallbackFrom?: string;
  fallbackSources?: string[];
}

export interface CountryRates {
  meta?: {
    generatedAt?: string;
    source?: string;
    license?: string;
    url?: string;
    note?: string;
  };
  world: CountryRateEntry;
  countries: Record<string, CountryRateEntry>;
}

export interface IndicatorEntry {
  value: number;
  deseasonalized?: number;
  annualTotalTonnes?: number;
  unit: string;
  observedDate: string;
  estimationType: EstimationType;
  source: string;
  url: string;
  license?: string;
  note?: string;
}

export interface Indicators {
  meta?: {
    generatedAt?: string;
    note?: string;
  };
  indicators: Record<string, IndicatorEntry>;
}

export interface DataMeta {
  populationYear: number;
  worldPopulation: number;
  regions: number;
  countries?: number;
  populationBaseline?: string;
  countryPolygons?: string;
  timezonePolygons?: string;
  sliversMerged?: number;
  adultPopFallbacks?: Record<string, string>;
}

export interface CountryDatum {
  value: number;
  share: number;
  pop: number;
}

export interface ActivityTick {
  rate: number | null;
  stock: number | null;
  netChangePerSec: number | null;
  soFarToday: number | null;
  soFarTodayUnit: string;
  dayBasis: DayBasis;
  observedDate?: string;
  byCountry: Record<string, CountryDatum>;
}

export interface TickResult {
  utc: number;
  selectedIso3: string | null;
  population: number;
  worldPopulation: number;
  activities: Record<string, ActivityTick>;
}

export interface ModelData {
  regions: Region[];
  activities: Activity[];
  curves: Curves;
  countryRates?: CountryRates;
  indicators?: Indicators;
  meta?: DataMeta;
}

export interface CountryRateInfo {
  label: string;
  value: string;
  year: number | null;
  source: string;
  fallbackFrom: string | null;
}

export interface Model {
  activities: Activity[];
  regions: Region[];
  curves: Curves;
  countryRates: CountryRates | null;
  indicators: Indicators | null;
  meta: DataMeta | null;
  tick(utc: Date, selectedIso3?: string | null): TickResult;
  tickPair(
    utc: Date,
    selectedIso3?: string | null,
    detailActivityId?: string | null,
  ): { world: TickResult; result: TickResult };
  curveFor(activityId: string, iso3: string): DayCurve;
  popFor(region: Region, demographic: Demographic): number;
  effectiveNPerDay(activity: Activity, iso3: string): number;
  countryRateInfo(activityId: string, iso3: string): CountryRateInfo | null;
  localInfo(utc: Date, tzid: string): LocalTimeInfo;
}

export interface LocalTimeInfo {
  hour: number;
  weekday: number;
  tomorrowWeekday: number;
  isWeekend: boolean;
  tomorrowIsWeekend: boolean;
  midnightUtcMs: number;
  offsetMin: number;
  isDstDay: boolean;
}

interface TzMinuteCache {
  offsetMin: number;
  year: number;
  month: number;
  day: number;
  weekday: number;
  tomorrowWeekday: number;
  midnightUtcMs: number;
  offsetAtMidnightMin: number;
  isDstDay: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const tzCache = new Map<string, Map<number, TzMinuteCache>>();
const MAX_TZ_CACHE_BUCKETS = 32;

function formatter(tzid: string): Intl.DateTimeFormat {
  let f = formatters.get(tzid);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tzid,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tzid, f);
  }
  return f;
}

function getTzParts(utcMs: number, tzid: string) {
  const parts = formatter(tzid).formatToParts(new Date(utcMs));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value) % 24;
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
  }
  return { year, month, day, hour, minute, second };
}

function computeOffsetMin(utcMs: number, tzid: string): number {
  const p = getTzParts(utcMs, tzid);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const roundedUtc = Math.floor(utcMs / 1000) * 1000;
  return Math.round((asUtc - roundedUtc) / 60_000);
}

/** Find the UTC timestamp of local 00:00:00 for the given local calendar date. */
function findLocalMidnightUtc(
  year: number,
  month: number,
  day: number,
  tzid: string,
  approxOffsetMin: number,
): { midnightUtcMs: number; offsetAtMidnightMin: number } {
  const localMidnightAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let guess = localMidnightAsUtc - approxOffsetMin * 60_000;
  // Two-pass fixed-point iteration handles DST transitions occurring between midnight and now.
  for (let i = 0; i < 2; i++) {
    const off = computeOffsetMin(guess, tzid);
    guess = localMidnightAsUtc - off * 60_000;
  }
  const offsetAtMidnightMin = computeOffsetMin(guess, tzid);
  return { midnightUtcMs: guess, offsetAtMidnightMin };
}

function getTzMinuteCache(utcMs: number, tzid: string): TzMinuteCache {
  const minuteBucket = Math.floor(utcMs / 60_000);
  let byMinute = tzCache.get(tzid);
  if (!byMinute) {
    byMinute = new Map();
    tzCache.set(tzid, byMinute);
  }
  let entry = byMinute.get(minuteBucket);
  if (!entry) {
    const p = getTzParts(utcMs, tzid);
    const roundedUtc = Math.floor(utcMs / 1000) * 1000;
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offsetMin = Math.round((asUtc - roundedUtc) / 60_000);
    const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    const tomorrowWeekday = (weekday + 1) % 7;
    const { midnightUtcMs, offsetAtMidnightMin } = findLocalMidnightUtc(
      p.year,
      p.month,
      p.day,
      tzid,
      offsetMin,
    );
    entry = {
      offsetMin,
      year: p.year,
      month: p.month,
      day: p.day,
      weekday,
      tomorrowWeekday,
      midnightUtcMs,
      offsetAtMidnightMin,
      isDstDay: offsetAtMidnightMin !== offsetMin,
    };
    if (byMinute.size >= MAX_TZ_CACHE_BUCKETS) {
      const oldest = byMinute.keys().next().value;
      if (oldest !== undefined) byMinute.delete(oldest);
    }
    byMinute.set(minuteBucket, entry);
  }
  return entry;
}

export function localInfo(utc: Date, tzid: string): LocalTimeInfo {
  const utcMs = utc.getTime();
  const c = getTzMinuteCache(utcMs, tzid);
  const localMs = utcMs + c.offsetMin * 60_000;
  const msInDay = ((localMs % 86_400_000) + 86_400_000) % 86_400_000;
  const hour = msInDay / 3_600_000;
  const isWeekend = c.weekday === 0 || c.weekday === 6;
  const tomorrowIsWeekend = c.tomorrowWeekday === 0 || c.tomorrowWeekday === 6;
  return {
    hour,
    weekday: c.weekday,
    tomorrowWeekday: c.tomorrowWeekday,
    isWeekend,
    tomorrowIsWeekend,
    midnightUtcMs: c.midnightUtcMs,
    offsetMin: c.offsetMin,
    isDstDay: c.isDstDay,
  };
}

/** Backwards-compatible helper returning continuous local hour (0..24) and weekday (0=Sun..6=Sat). */
export function localHour(utc: Date, tzid: string): { hour: number; weekday: number } {
  const info = localInfo(utc, tzid);
  return { hour: info.hour, weekday: info.weekday };
}

/**
 * Day-type multiplier preserving the exact 7-day average:
 * (5 * weekdayScale + 2 * weekendScale) / 7 === 1.
 */
export function scaleForDay(weekendScale: number, isWeekend: boolean): number {
  if (weekendScale === 1) return 1;
  return isWeekend ? weekendScale : (7 - 2 * weekendScale) / 5;
}

/** Linear interpolation of a 24-hour curve wrapping around to 24. */
export function interp(curve: number[], h: number): number {
  const x = Math.min(Math.max(h, 0), 24 - 1e-9);
  const i = Math.floor(x);
  const frac = x - i;
  return curve[i]! * (1 - frac) + curve[(i + 1) % 24]! * frac;
}

/**
 * Continuous piecewise-linear interpolation across hour boundaries AND across midnight
 * into the neighbouring day's curve/scale (so Fri 23:59 -> Sat 00:00 and Sun 23:59 -> Mon 00:00
 * have no discontinuities).
 */
export function interpDay(
  cToday: number[],
  scaleToday: number,
  cTomorrow: number[],
  scaleTomorrow: number,
  h: number,
): number {
  const x = Math.min(Math.max(h, 0), 24 - 1e-9);
  const i = Math.floor(x);
  const frac = x - i;
  const v0 = cToday[i]! * scaleToday;
  const v1 = i < 23 ? cToday[i + 1]! * scaleToday : cTomorrow[0]! * scaleTomorrow;
  return v0 + (v1 - v0) * frac;
}

/** Analytical slope dv/dh (units per local hour) of `interpDay` at hour `h`. */
export function slopeDayPerHour(
  cToday: number[],
  scaleToday: number,
  cTomorrow: number[],
  scaleTomorrow: number,
  h: number,
): number {
  const x = Math.min(Math.max(h, 0), 24 - 1e-9);
  const i = Math.floor(x);
  const v0 = cToday[i]! * scaleToday;
  const v1 = i < 23 ? cToday[i + 1]! * scaleToday : cTomorrow[0]! * scaleTomorrow;
  return v1 - v0;
}

/** Exact integral of a single linear segment clamped at `cap` on [0, dt]. */
function trapezoidClamped(y0: number, y1: number, dt: number, cap: number): number {
  if (dt <= 0) return 0;
  if (cap >= Number.POSITIVE_INFINITY) {
    return 0.5 * (y0 + y1) * dt;
  }
  const c0 = Math.min(y0, cap);
  const c1 = Math.min(y1, cap);
  if (y0 <= cap && y1 <= cap) {
    return 0.5 * (y0 + y1) * dt;
  }
  if (y0 >= cap && y1 >= cap) {
    return cap * dt;
  }
  // Linear segment crosses `cap` once at fraction tCross in (0, 1)
  const tCross = (cap - y0) / (y1 - y0);
  const t1 = tCross * dt;
  const t2 = dt - t1;
  return 0.5 * (c0 + cap) * t1 + 0.5 * (cap + c1) * t2;
}

/**
 * Exact trapezoidal integral of `min(interpDay(...), clampMax)` from 0 to `h`
 * (over both whole hours AND the final partial hour).
 */
export function integrateTrapezoid(
  cToday: number[],
  scaleToday: number,
  cTomorrow: number[],
  scaleTomorrow: number,
  h: number,
  clampMax = Number.POSITIVE_INFINITY,
): number {
  const x = Math.min(Math.max(h, 0), 24);
  if (x === 0) return 0;
  const full = Math.min(Math.floor(x), 23);
  let sum = 0;
  for (let i = 0; i < full; i++) {
    const v0 = cToday[i]! * scaleToday;
    const v1 = cToday[i + 1]! * scaleToday;
    sum += trapezoidClamped(v0, v1, 1, clampMax);
  }
  const frac = x - full;
  if (frac > 0) {
    const v0 = cToday[full]! * scaleToday;
    const v1 = full < 23 ? cToday[full + 1]! * scaleToday : cTomorrow[0]! * scaleTomorrow;
    const vh = v0 + (v1 - v0) * frac;
    sum += trapezoidClamped(v0, vh, frac, clampMax);
  }
  return sum;
}

/** Integrate over UTC time on a DST transition day in 15-minute steps + final partial step. */
function integrateDstDay(
  midnightUtcMs: number,
  utcMs: number,
  tzid: string,
  curve: DayCurve,
  weekendScale: number,
  clampMax: number,
): { integralHours: number; elapsedHours: number } {
  if (utcMs <= midnightUtcMs) return { integralHours: 0, elapsedHours: 0 };
  const stepMs = 15 * 60_000;
  let integralHours = 0;
  let prevMs = midnightUtcMs;
  const evalAt = (ms: number): number => {
    const info = localInfo(new Date(ms), tzid);
    const cT = info.isWeekend ? curve.weekend : curve.weekday;
    const cN = info.tomorrowIsWeekend ? curve.weekend : curve.weekday;
    const sT = scaleForDay(weekendScale, info.isWeekend);
    const sN = scaleForDay(weekendScale, info.tomorrowIsWeekend);
    return interpDay(cT, sT, cN, sN, info.hour);
  };
  let prevVal = evalAt(prevMs);
  while (prevMs < utcMs) {
    const nextMs = Math.min(utcMs, prevMs + stepMs);
    const dtHours = (nextMs - prevMs) / 3_600_000;
    const nextVal = evalAt(nextMs);
    integralHours += trapezoidClamped(prevVal, nextVal, dtHours, clampMax);
    prevMs = nextMs;
    prevVal = nextVal;
  }
  return { integralHours, elapsedHours: (utcMs - midnightUtcMs) / 3_600_000 };
}

export function popFor(region: Region, demographic: Demographic): number {
  switch (demographic) {
    case "all":
      return region.pop;
    case "adults15plus":
      return region.popM15plus + region.popF15plus;
    case "male15plus":
      return region.popM15plus;
    case "female15plus":
      return region.popF15plus;
  }
}

export function createModel(data: ModelData): Model {
  const totalPop = data.regions.reduce((s, r) => s + r.pop, 0);
  const curveCache = new Map<string, Map<string, DayCurve>>();
  const countryRates = data.countryRates ?? null;
  const indicators = data.indicators ?? null;
  const meta = data.meta ?? null;
  const populationYear = meta?.populationYear ?? 2026;
  const baselineMidYearMs = Date.UTC(populationYear, 6, 1);

  const byId = new Map<string, Activity>();
  for (const a of data.activities) {
    byId.set(a.id, a);
  }

  function curveFor(activityId: string, iso3: string): DayCurve {
    let m = curveCache.get(activityId);
    if (!m) {
      m = new Map();
      curveCache.set(activityId, m);
    }
    let c = m.get(iso3);
    if (!c) {
      const entry = data.curves[activityId];
      c = entry?.[iso3] ??
        entry?._default ?? { weekday: Array(24).fill(1), weekend: Array(24).fill(1) };
      m.set(iso3, c);
    }
    return c;
  }

  function effectiveNPerDay(activity: Activity, iso3: string): number {
    const cov = activity.covariate;
    if (!cov || cov === "solar" || !countryRates) return activity.nPerDay;
    const entry = countryRates.countries[iso3] ?? countryRates.world;
    const wld = countryRates.world;
    switch (cov) {
      case "cbr": {
        const cbr = entry.cbr ?? wld.cbr;
        return cbr !== undefined ? cbr / 1000 / 365.25 : activity.nPerDay;
      }
      case "cdr": {
        const cdr = entry.cdr ?? wld.cdr;
        return cdr !== undefined ? cdr / 1000 / 365.25 : activity.nPerDay;
      }
      case "internet": {
        const pct = entry.internetPct ?? wld.internetPct;
        return pct !== undefined ? activity.nPerDay * (pct / 100) : activity.nPerDay;
      }
      case "employment": {
        const pct = entry.employmentPct ?? wld.employmentPct;
        return pct !== undefined ? activity.nPerDay * (pct / 100) : activity.nPerDay;
      }
      case "youth": {
        const pct = entry.pop0to14Pct ?? wld.pop0to14Pct;
        const wPct = wld.pop0to14Pct;
        if (pct !== undefined && wPct !== undefined && wPct > 0) {
          return activity.nPerDay * Math.min(2.2, pct / wPct);
        }
        return activity.nPerDay;
      }
    }
  }

  function countryRateInfo(activityId: string, iso3: string): CountryRateInfo | null {
    const a = byId.get(activityId);
    if (!a || !a.covariate || a.covariate === "solar" || !countryRates) return null;
    const entry = countryRates.countries[iso3];
    const wld = countryRates.world;
    const fallbackFrom = entry?.fallbackFrom ?? null;
    const rec = entry ?? wld;
    switch (a.covariate) {
      case "cbr":
        return {
          label: "Crude birth rate",
          value: `${(rec.cbr ?? wld.cbr ?? 0).toFixed(1)} / 1,000 people/yr`,
          year: rec.cbrYear ?? wld.cbrYear ?? null,
          source: "UN WPP via World Bank WDI (SP.DYN.CBRT.IN)",
          fallbackFrom,
        };
      case "cdr":
        return {
          label: "Crude death rate",
          value: `${(rec.cdr ?? wld.cdr ?? 0).toFixed(1)} / 1,000 people/yr`,
          year: rec.cdrYear ?? wld.cdrYear ?? null,
          source: "UN WPP via World Bank WDI (SP.DYN.CDRT.IN)",
          fallbackFrom,
        };
      case "internet":
        return {
          label: "Internet users",
          value: `${(rec.internetPct ?? wld.internetPct ?? 0).toFixed(1)}% of population`,
          year: rec.internetYear ?? wld.internetYear ?? null,
          source: "ITU via World Bank WDI (IT.NET.USER.ZS)",
          fallbackFrom,
        };
      case "employment":
        return {
          label: "Employment ratio (15+)",
          value: `${(rec.employmentPct ?? wld.employmentPct ?? 0).toFixed(1)}% of adults 15+`,
          year: rec.employmentYear ?? wld.employmentYear ?? null,
          source: "ILOSTAT via World Bank WDI (SL.EMP.TOTL.SP.ZS)",
          fallbackFrom,
        };
      case "youth":
        return {
          label: "Population ages 0–14",
          value: `${(rec.pop0to14Pct ?? wld.pop0to14Pct ?? 0).toFixed(1)}% of population`,
          year: rec.pop0to14Year ?? wld.pop0to14Year ?? null,
          source: "UN WPP via World Bank WDI (SP.POP.0014.TO.ZS)",
          fallbackFrom,
        };
    }
  }

  function makeEmptyActivityTick(a: Activity): ActivityTick {
    const isObs = a.kind === "observation";
    const isState = a.kind === "state";
    const isGlobal = a.scope === "global";
    const isRateOnly = a.displayMode === "rate-only";
    return {
      rate: isState || isObs ? null : 0,
      stock: isRateOnly || isObs ? null : 0,
      netChangePerSec: isState ? 0 : null,
      soFarToday: isObs ? null : 0,
      soFarTodayUnit: isState ? "person-hours" : a.unit,
      dayBasis: isObs ? "static" : isGlobal ? "utc-day" : "local-midnight",
      byCountry: {},
    };
  }

  function populateGlobalActivities(utc: Date, target: Record<string, ActivityTick>): void {
    const utcMs = utc.getTime();
    const utcMidnight = Date.UTC(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    const elapsedUtcSec = Math.max(0, (utcMs - utcMidnight) / 1000);
    for (const a of data.activities) {
      if (a.scope !== "global") continue;
      const ind = indicators?.indicators[a.id];
      const t = target[a.id]!;
      if (a.kind === "observation") {
        t.stock = ind?.value ?? null;
        t.rate = null;
        t.netChangePerSec = null;
        t.soFarToday = null;
        t.observedDate = ind?.observedDate;
        t.dayBasis = "static";
      } else {
        const ratePerSec = ind?.value ?? 0;
        t.rate = ratePerSec;
        t.stock = null;
        t.soFarToday = ratePerSec * elapsedUtcSec;
        t.observedDate = ind?.observedDate;
        t.dayBasis = "utc-day";
      }
    }
  }

  function finalizeCountries(
    target: Record<string, ActivityTick>,
    countryPop: Map<string, number>,
    countryAdults: Map<string, number>,
    countryM15: Map<string, number>,
    countryF15: Map<string, number>,
  ): void {
    for (const a of data.activities) {
      if (a.scope === "global") continue;
      const t = target[a.id]!;
      for (const [iso3, d] of Object.entries(t.byCountry)) {
        const denom =
          a.demographic === "all"
            ? (countryPop.get(iso3) ?? 0)
            : a.demographic === "adults15plus"
              ? (countryAdults.get(iso3) ?? 0)
              : a.demographic === "male15plus"
                ? (countryM15.get(iso3) ?? 0)
                : (countryF15.get(iso3) ?? 0);
        d.pop = denom;
        d.share = denom > 0 ? d.value / denom : 0;
      }
    }
  }

  function computeSingleOrPair(
    utc: Date,
    selectedIso3: string | null,
    includeWorld: boolean,
  ): { world: TickResult; result: TickResult } {
    const utcMs = utc.getTime();
    const worldActivities: Record<string, ActivityTick> = {};
    const selActivities: Record<string, ActivityTick> = {};
    for (const a of data.activities) {
      worldActivities[a.id] = makeEmptyActivityTick(a);
      if (selectedIso3) selActivities[a.id] = makeEmptyActivityTick(a);
    }

    const countryPop = new Map<string, number>();
    const countryAdults = new Map<string, number>();
    const countryM15 = new Map<string, number>();
    const countryF15 = new Map<string, number>();

    let selPop = 0;

    // Precompute UTC solar positions once per tick for in-daylight stock, slope, and integral
    const subNow = subsolarPoint(utc);
    const subMinus = subsolarPoint(new Date(utcMs - 60_000));
    const subPlus = subsolarPoint(new Date(utcMs + 60_000));
    const subAtHourCache = new Map<number, SubsolarPoint>();
    const cachedSubAtMs = (ms: number): SubsolarPoint => {
      const hourBucket = Math.floor(ms / 3_600_000);
      let s = subAtHourCache.get(hourBucket);
      if (!s) {
        s = subsolarPoint(new Date(ms));
        subAtHourCache.set(hourBucket, s);
      }
      return s;
    };
    const regionalActivities = data.activities.filter((a) => a.scope !== "global");

    interface RawReg {
      rate: number;
      stock: number;
      netChangePerSec: number;
      soFar: number;
    }

    const raw = new Map<string, RawReg>();
    const prevRegions = includeWorld
      ? data.regions
      : selectedIso3
        ? data.regions.filter((r) => r.iso3 === selectedIso3)
        : data.regions;

    for (const r of prevRegions) {
      const isSelected = selectedIso3 !== null && r.iso3 === selectedIso3;
      const rAll = r.pop;
      const rAdults = r.popM15plus + r.popF15plus;
      countryPop.set(r.iso3, (countryPop.get(r.iso3) ?? 0) + rAll);
      countryAdults.set(r.iso3, (countryAdults.get(r.iso3) ?? 0) + rAdults);
      countryM15.set(r.iso3, (countryM15.get(r.iso3) ?? 0) + r.popM15plus);
      countryF15.set(r.iso3, (countryF15.get(r.iso3) ?? 0) + r.popF15plus);
      if (isSelected) selPop += rAll;

      const info = localInfo(utc, r.tzid);
      const { hour, isWeekend, tomorrowIsWeekend, midnightUtcMs, isDstDay } = info;
      const elapsedHours = isDstDay ? (utcMs - midnightUtcMs) / 3_600_000 : hour;

      raw.clear();
      for (const a of regionalActivities) {
        if (a.id === "awake") continue;
        const pop = popFor(r, a.demographic);
        if (pop <= 0) {
          raw.set(a.id, { rate: 0, stock: 0, netChangePerSec: 0, soFar: 0 });
          continue;
        }
        if (a.covariate === "solar") {
          const frac = daylightFractionFromSubsolar(subNow, r.lat, r.lon);
          const fracMinus = daylightFractionFromSubsolar(subMinus, r.lat, r.lon);
          const fracPlus = daylightFractionFromSubsolar(subPlus, r.lat, r.lon);
          const stock = pop * frac;
          const netChangePerSec = (pop * (fracPlus - fracMinus)) / 120;
          // Integrate daylight over elapsed local day using cached hourly subsolar points
          const stepCount = Math.max(1, Math.min(24, Math.ceil(elapsedHours)));
          let daySum = 0;
          let pMs = midnightUtcMs;
          let pFrac = daylightFractionFromSubsolar(cachedSubAtMs(pMs), r.lat, r.lon);
          for (let s = 1; s <= stepCount; s++) {
            const nMs = midnightUtcMs + ((utcMs - midnightUtcMs) * s) / stepCount;
            const nSub = s === stepCount ? subNow : cachedSubAtMs(nMs);
            const nFrac = daylightFractionFromSubsolar(nSub, r.lat, r.lon);
            daySum += 0.5 * (pFrac + nFrac) * ((nMs - pMs) / 3_600_000);
            pMs = nMs;
            pFrac = nFrac;
          }
          raw.set(a.id, { rate: 0, stock, netChangePerSec, soFar: pop * daySum });
          continue;
        }

        const nPerDay = effectiveNPerDay(a, r.iso3);
        const dayCurve = curveFor(a.id, r.iso3);
        const cToday = isWeekend ? dayCurve.weekend : dayCurve.weekday;
        const cTomorrow = tomorrowIsWeekend ? dayCurve.weekend : dayCurve.weekday;
        const sToday = scaleForDay(a.weekendScale, isWeekend);
        const sTomorrow = scaleForDay(a.weekendScale, tomorrowIsWeekend);

        const f = interpDay(cToday, sToday, cTomorrow, sTomorrow, hour);
        const slopeHr = slopeDayPerHour(cToday, sToday, cTomorrow, sTomorrow, hour);

        if (a.kind === "state") {
          const factor = nPerDay / 24;
          const clampMax = factor > 0 ? 1 / factor : Number.POSITIVE_INFINITY;
          const rawStock = pop * factor * f;
          const isClamped = rawStock >= pop;
          const stock = isClamped ? pop : rawStock;
          const netChangePerSec = isClamped ? 0 : (pop * factor * slopeHr) / 3600;
          const integral = isDstDay
            ? integrateDstDay(midnightUtcMs, utcMs, r.tzid, dayCurve, a.weekendScale, clampMax)
                .integralHours
            : integrateTrapezoid(cToday, sToday, cTomorrow, sTomorrow, hour, clampMax);
          raw.set(a.id, { rate: 0, stock, netChangePerSec, soFar: pop * factor * integral });
        } else {
          const rate = (pop * nPerDay * f) / 86400;
          const stock = rate * a.durationSec;
          const integral = isDstDay
            ? integrateDstDay(
                midnightUtcMs,
                utcMs,
                r.tzid,
                dayCurve,
                a.weekendScale,
                Number.POSITIVE_INFINITY,
              ).integralHours
            : integrateTrapezoid(cToday, sToday, cTomorrow, sTomorrow, hour);
          raw.set(a.id, {
            rate,
            stock,
            netChangePerSec: 0,
            soFar: (pop * nPerDay * integral) / 24,
          });
        }
      }

      // Derive awake strictly from population and sleeping (stock, net change, AND person-hours!)
      const sleeping = raw.get("sleeping");
      if (sleeping) {
        const awakeStock = Math.max(0, rAll - sleeping.stock);
        const awakeSoFar = Math.max(0, rAll * elapsedHours - sleeping.soFar);
        raw.set("awake", {
          rate: 0,
          stock: awakeStock,
          netChangePerSec: -sleeping.netChangePerSec,
          soFar: awakeSoFar,
        });
      }

      // Apply justified containment clamps in catalog order
      for (const a of regionalActivities) {
        const m = raw.get(a.id);
        if (!m || !a.maxOf) continue;
        const parentStock =
          a.maxOf === "__pop__"
            ? popFor(r, a.demographic)
            : (raw.get(a.maxOf)?.stock ?? Number.POSITIVE_INFINITY);
        if (m.stock > parentStock) {
          if (a.kind === "state") {
            m.stock = parentStock;
            m.netChangePerSec = 0;
          } else if (a.durationSec > 0) {
            m.stock = parentStock;
            m.rate = parentStock / a.durationSec;
          }
        }
      }

      // Accumulate into world and (if matched) selected country
      for (const a of regionalActivities) {
        const m = raw.get(a.id);
        if (!m) continue;
        const primary = a.kind === "state" ? m.stock : m.rate;

        if (includeWorld) {
          const wt = worldActivities[a.id]!;
          if (a.kind === "state") {
            wt.stock = (wt.stock ?? 0) + m.stock;
            wt.netChangePerSec = (wt.netChangePerSec ?? 0) + m.netChangePerSec;
          } else {
            wt.rate = (wt.rate ?? 0) + m.rate;
            if (a.displayMode !== "rate-only") {
              wt.stock = (wt.stock ?? 0) + m.stock;
            }
          }
          wt.soFarToday = (wt.soFarToday ?? 0) + m.soFar;
          const prev = wt.byCountry[r.iso3];
          if (prev) {
            prev.value += primary;
          } else {
            wt.byCountry[r.iso3] = { value: primary, share: 0, pop: 0 };
          }
        }

        if (isSelected) {
          const st = selActivities[a.id]!;
          if (a.kind === "state") {
            st.stock = (st.stock ?? 0) + m.stock;
            st.netChangePerSec = (st.netChangePerSec ?? 0) + m.netChangePerSec;
          } else {
            st.rate = (st.rate ?? 0) + m.rate;
            if (a.displayMode !== "rate-only") {
              st.stock = (st.stock ?? 0) + m.stock;
            }
          }
          st.soFarToday = (st.soFarToday ?? 0) + m.soFar;
          const prev = st.byCountry[r.iso3];
          if (prev) {
            prev.value += primary;
          } else {
            st.byCountry[r.iso3] = { value: primary, share: 0, pop: 0 };
          }
        }
      }
    }

    if (includeWorld) {
      populateGlobalActivities(utc, worldActivities);
      finalizeCountries(worldActivities, countryPop, countryAdults, countryM15, countryF15);
    }
    if (selectedIso3) {
      populateGlobalActivities(utc, selActivities);
      finalizeCountries(selActivities, countryPop, countryAdults, countryM15, countryF15);
    }

    const basePop = includeWorld ? worldActivities : selActivities;
    const bornRate = basePop["born"]?.rate ?? 0;
    const diedRate = basePop["died"]?.rate ?? 0;
    const worldPopulation = includeWorld
      ? totalPop + ((bornRate - diedRate) * (utcMs - baselineMidYearMs)) / 1000
      : totalPop;

    const world: TickResult = {
      utc: utcMs,
      selectedIso3: null,
      population: totalPop,
      worldPopulation,
      activities: worldActivities,
    };

    const result: TickResult = selectedIso3
      ? {
          utc: utcMs,
          selectedIso3,
          population: selPop,
          worldPopulation,
          activities: selActivities,
        }
      : world;

    return { world, result };
  }

  function tick(utc: Date, selectedIso3: string | null = null): TickResult {
    if (!selectedIso3) {
      return computeSingleOrPair(utc, null, true).world;
    }
    return computeSingleOrPair(utc, selectedIso3, false).result;
  }

  function tickPair(
    utc: Date,
    selectedIso3: string | null = null,
  ): { world: TickResult; result: TickResult } {
    return computeSingleOrPair(utc, selectedIso3, true);
  }

  return {
    activities: data.activities,
    regions: data.regions,
    curves: data.curves,
    countryRates,
    indicators,
    meta,
    tick,
    tickPair,
    curveFor,
    popFor,
    effectiveNPerDay,
    countryRateInfo,
    localInfo,
  };
}

export async function loadModelData(baseUrl = ""): Promise<ModelData> {
  const [regions, activities, curves, countryRates, indicators, meta] = await Promise.all([
    fetch(`${baseUrl}data/regions.json`).then((r) => r.json()),
    fetch(`${baseUrl}data/activities.json`).then((r) => r.json()),
    fetch(`${baseUrl}data/curves.json`).then((r) => r.json()),
    fetch(`${baseUrl}data/country_rates.json`).then((r) => r.json()),
    fetch(`${baseUrl}data/indicators.json`).then((r) => r.json()),
    fetch(`${baseUrl}data/meta.json`).then((r) => r.json()),
  ]);
  return { regions, activities, curves, countryRates, indicators, meta };
}

export async function loadModel(baseUrl = ""): Promise<Model> {
  const data = await loadModelData(baseUrl);
  return createModel(data);
}

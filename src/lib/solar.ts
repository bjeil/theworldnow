/**
 * NOAA solar geometry calculations (public domain formulas).
 * Reference: https://gml.noaa.gov/grad/solcalc/calcdetails.html
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface SubsolarPoint {
  lat: number;
  lon: number;
}

/** Normalize an angle in degrees to (-180, 180]. */
function wrapLon(lon: number): number {
  let x = ((((lon + 180) % 360) + 360) % 360) - 180;
  if (x === -180) x = 180;
  return x;
}

/** Day of year (1..366) in UTC. */
function dayOfYearUtc(utc: Date): number {
  const start = Date.UTC(utc.getUTCFullYear(), 0, 1);
  return Math.floor((utc.getTime() - start) / 86_400_000) + 1;
}

/** Fractional year angle gamma (radians), following NOAA's solar position approximation. */
function fractionalYearGamma(utc: Date): number {
  const year = utc.getUTCFullYear();
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInYear = isLeap ? 366 : 365;
  const doy = dayOfYearUtc(utc);
  const hour =
    utc.getUTCHours() +
    utc.getUTCMinutes() / 60 +
    utc.getUTCSeconds() / 3600 +
    utc.getUTCMilliseconds() / 3_600_000;
  return ((2 * Math.PI) / daysInYear) * (doy - 1 + (hour - 12) / 24);
}

/**
 * Returns the geographic coordinates (lat/lon in degrees) directly beneath the Sun
 * at the given UTC instant.
 */
export function subsolarPoint(utc: Date): SubsolarPoint {
  const g = fractionalYearGamma(utc);

  // Equation of time in minutes
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));

  // Solar declination in radians
  const declRad =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);

  const utcMinutes =
    utc.getUTCHours() * 60 +
    utc.getUTCMinutes() +
    utc.getUTCSeconds() / 60 +
    utc.getUTCMilliseconds() / 60_000;

  // True solar noon occurs at longitude where UTC minutes + eqTime + 4*lon = 720
  const lon = wrapLon((720 - utcMinutes - eqTime) / 4);
  return { lat: declRad * RAD2DEG, lon };
}

/** Solar elevation angle above the horizon (degrees) from a precomputed subsolar point. */
export function solarElevationFromSubsolar(sub: SubsolarPoint, lat: number, lon: number): number {
  const lat1 = lat * DEG2RAD;
  const lat2 = sub.lat * DEG2RAD;
  const dLon = (lon - sub.lon) * DEG2RAD;
  const sinElev =
    Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return Math.asin(Math.min(1, Math.max(-1, sinElev))) * RAD2DEG;
}

/** Solar elevation angle above the horizon (degrees) at (lat, lon) for a given UTC instant. */
export function solarElevationDeg(utc: Date, lat: number, lon: number): number {
  return solarElevationFromSubsolar(subsolarPoint(utc), lat, lon);
}

/**
 * Smooth daylight indicator in [0, 1] from a precomputed subsolar point using
 * atmospheric-refraction sunrise/sunset (-0.833°) with a gentle transition band to +0.833°.
 */
export function daylightFractionFromSubsolar(sub: SubsolarPoint, lat: number, lon: number): number {
  const elev = solarElevationFromSubsolar(sub, lat, lon);
  const low = -0.833;
  const high = 0.833;
  if (elev <= low) return 0;
  if (elev >= high) return 1;
  const t = (elev - low) / (high - low);
  // Smoothstep for continuous derivatives at horizon boundaries
  return t * t * (3 - 2 * t);
}

/** Smooth daylight indicator in [0, 1] for a given UTC instant and geographic coordinate. */
export function daylightFraction(utc: Date, lat: number, lon: number): number {
  return daylightFractionFromSubsolar(subsolarPoint(utc), lat, lon);
}

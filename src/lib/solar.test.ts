import { describe, expect, it } from "vitest";
import { daylightFraction, solarElevationDeg, subsolarPoint } from "./solar";

describe("solar geometry", () => {
  it("places the sun near the equator at equinox and near ±23.4° at solstices", () => {
    const eq = subsolarPoint(new Date("2025-03-20T12:00:00Z"));
    const jun = subsolarPoint(new Date("2025-06-21T12:00:00Z"));
    const dec = subsolarPoint(new Date("2025-12-21T12:00:00Z"));
    expect(Math.abs(eq.lat)).toBeLessThan(1.5);
    expect(jun.lat).toBeGreaterThan(22.5);
    expect(jun.lat).toBeLessThan(24.0);
    expect(dec.lat).toBeLessThan(-22.5);
    expect(dec.lat).toBeGreaterThan(-24.0);
  });

  it("gives daytime at solar noon and nighttime at antipode", () => {
    const utc = new Date("2025-06-21T12:00:00Z");
    const sub = subsolarPoint(utc);
    expect(solarElevationDeg(utc, sub.lat, sub.lon)).toBeGreaterThan(89);
    expect(daylightFraction(utc, sub.lat, sub.lon)).toBe(1);
    const antiLon = ((sub.lon + 180 + 180) % 360) - 180;
    expect(daylightFraction(utc, -sub.lat, antiLon)).toBe(0);
  });
});

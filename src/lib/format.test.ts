import { describe, expect, it } from "vitest";
import { fmtBig, fmtInt, fmtPersonHours, fmtRate, fmtSignedRate, fmtUtcTime } from "./format";

describe("format", () => {
  it("floors and groups integers", () => {
    expect(fmtInt(1234567.9)).toBe("1,234,567");
  });

  it("abbreviates millions and billions with appropriate precision", () => {
    expect(fmtBig(999999)).toBe("999,999");
    expect(fmtBig(1000000)).toBe("1.0M");
    expect(fmtBig(7657885833)).toBe("7.66B");
    expect(fmtBig(1000000000)).toBe("1.00B");
    expect(fmtBig(4300)).toBe("4,300");
  });

  it("formats rates, signed net flow, person-hours, and UTC time", () => {
    expect(fmtRate(4.3)).toBe("4.3");
    expect(fmtRate(0.42)).toBe("0.42");
    expect(fmtRate(99000)).toBe("99,000");
    expect(fmtSignedRate(1250)).toBe("+1,250/s");
    expect(fmtSignedRate(-4.2)).toBe("−4.2/s");
    expect(fmtSignedRate(0.01)).toBe("0/s");
    expect(fmtPersonHours(4.5e10)).toBe("45.00B person-hrs");
    expect(fmtUtcTime(Date.UTC(2025, 0, 1, 9, 5))).toBe("09:05 UTC");
  });
});

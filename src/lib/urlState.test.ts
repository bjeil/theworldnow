import { describe, expect, it } from "vitest";
import { formatHashState, parseHashState } from "./urlState";

describe("urlState", () => {
  it("omits defaults when formatting and round-trips selections", () => {
    expect(formatHashState({ tab: "overview", activity: "sleeping", country: null })).toBe("");
    const h = formatHashState({ tab: "food", activity: "eating", country: "NOR" });
    expect(h).toBe("#tab=food&activity=eating&country=NOR");
    expect(parseHashState(h)).toEqual({ tab: "food", activity: "eating", country: "NOR" });
  });

  it("rejects invalid country codes", () => {
    expect(parseHashState("#country=NO")).toEqual({ tab: null, activity: null, country: null });
    expect(parseHashState("#country=nor")).toEqual({ tab: null, activity: null, country: "NOR" });
  });
});

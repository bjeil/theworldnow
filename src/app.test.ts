// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.svelte";
import regions from "../test/fixtures/regions.sample.json";
import curves from "../test/fixtures/curves.sample.json";
import countryRates from "../test/fixtures/country_rates.sample.json";
import meta from "../test/fixtures/meta.json";
import activities from "../public/data/activities.json";
import indicators from "../public/data/indicators.json";

describe("App UI", () => {
  beforeEach(() => {
    window.location.hash = "";
    localStorage.clear();
    // Force main-thread fallback in happy-dom by stubbing fetch with fixture datasets
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("regions.json")) return { json: async () => regions };
        if (url.includes("activities.json")) return { json: async () => activities };
        if (url.includes("curves.json")) return { json: async () => curves };
        if (url.includes("country_rates.json")) return { json: async () => countryRates };
        if (url.includes("indicators.json")) return { json: async () => indicators };
        if (url.includes("meta.json")) return { json: async () => meta };
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders overview, headline strip, tabs, dynamic theme toggle, and detail panel", async () => {
    render(App);
    expect(await screen.findByText("Right now worldwide")).toBeTruthy();

    // Dynamic theme toggle switches label between light and dark
    const themeBtn = screen.getByRole("button", { name: /Switch to (light|dark) theme/i });
    const initialLabel = themeBtn.getAttribute("aria-label") ?? "";
    await fireEvent.click(themeBtn);
    const nextLabel = themeBtn.getAttribute("aria-label") ?? "";
    expect(nextLabel).not.toBe(initialLabel);

    // Keyboard tab navigation switches categories (wait for async fixture load)
    const overviewTab = await screen.findByRole("tab", { name: /Overview/i });
    overviewTab.focus();
    await fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    const sleepTab = screen.getByRole("tab", { name: /Sleep & circadian/i });
    expect(sleepTab.getAttribute("aria-selected")).toBe("true");

    // State card shows person-hours (not /s)
    const sleepPanelCard = screen
      .getAllByRole("button", { name: /Sleeping/i })
      .find((el) => el.textContent?.includes("person-hrs"));
    expect(sleepPanelCard).toBeTruthy();

    // Search filters counters across categories; rate-only card shows beats/s
    const searchInput = screen.getByPlaceholderText("Find a counter…");
    await fireEvent.input(searchInput, { target: { value: "Heartbeats" } });
    const hbCard = await screen.findByRole("button", { name: /Heartbeats/i });
    expect(hbCard.textContent).toContain("beats/s");
    await fireEvent.click(hbCard);
    expect(screen.getByRole("complementary", { name: /Details for Heartbeats/i })).toBeTruthy();

    // Country filter updates page heading
    const filterToggle = screen.getByRole("button", { name: /Filter by country/i });
    await fireEvent.click(filterToggle);
    const norwayBtn = await screen.findByRole("button", { name: /Norway \(NOR\)/i });
    await fireEvent.click(norwayBtn);
    expect(await screen.findByText("Right now in Norway")).toBeTruthy();
  });
});

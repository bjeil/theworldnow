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
import atlas from "world-atlas/countries-50m.json";

describe("App UI", () => {
  beforeEach(() => {
    window.location.hash = "";
    localStorage.clear();
    // Force main-thread fallback in happy-dom by stubbing fetch with fixture datasets
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("regions.json")) return { ok: true, json: async () => regions };
        if (url.includes("activities.json")) return { ok: true, json: async () => activities };
        if (url.includes("curves.json")) return { ok: true, json: async () => curves };
        if (url.includes("country_rates.json")) return { ok: true, json: async () => countryRates };
        if (url.includes("indicators.json")) return { ok: true, json: async () => indicators };
        if (url.includes("meta.json")) return { ok: true, json: async () => meta };
        if (url.includes("countries-50m")) return { ok: true, json: async () => atlas };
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

  it("hides 18+ intimacy counters by default and toggles them cleanly", async () => {
    render(App);
    await screen.findByRole("tab", { name: /Overview/i });

    // Searching "Having sex" yields no match while 18+ is off
    const searchInput = screen.getByPlaceholderText("Find a counter…");
    await fireEvent.input(searchInput, { target: { value: "Having sex" } });
    expect(await screen.findByText("No match")).toBeTruthy();

    // Intimacy & feelings tab shows Kissing/Hugging + opt-in button, hides Having sex
    const intimacyTab = screen.getByRole("tab", { name: /Intimacy & feelings/i });
    await fireEvent.click(intimacyTab);
    expect(await screen.findByRole("button", { name: /Kissing/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Hugging/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Having sex/i })).toBeNull();

    // Opting in reveals Having sex (participants)
    const showBtn = screen.getByRole("button", { name: /Show 18\+ counters/i });
    await fireEvent.click(showBtn);
    const sexCard = await screen.findByRole("button", { name: /Having sex \(participants\)/i });
    await fireEvent.click(sexCard);
    expect(
      screen.getByRole("complementary", { name: /Details for Having sex \(participants\)/i }),
    ).toBeTruthy();
    expect(window.location.hash).not.toContain("activity=sex");

    // Opting out hides it again and resets detail panel away from it
    const hideBtn = screen.getByRole("button", { name: /Hide 18\+ counters/i });
    await fireEvent.click(hideBtn);
    expect(screen.queryByRole("button", { name: /Having sex/i })).toBeNull();
    expect(screen.queryByRole("complementary", { name: /Details for Having sex/i })).toBeNull();
  });
});

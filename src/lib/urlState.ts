export interface UrlState {
  tab: string | null;
  activity: string | null;
  country: string | null;
}

export function parseHashState(hash: string): UrlState {
  const clean = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!clean) return { tab: null, activity: null, country: null };
  const params = new URLSearchParams(clean);
  const tab = params.get("tab")?.trim() || null;
  const activity = params.get("activity")?.trim() || null;
  const countryRaw = params.get("country")?.trim().toUpperCase() || null;
  const country = countryRaw && /^[A-Z]{3}$/.test(countryRaw) ? countryRaw : null;
  return { tab, activity, country };
}

export function formatHashState(state: UrlState): string {
  const params = new URLSearchParams();
  if (state.tab && state.tab !== "overview") params.set("tab", state.tab);
  if (state.activity && state.activity !== "sleeping") params.set("activity", state.activity);
  if (state.country) params.set("country", state.country);
  const str = params.toString();
  return str ? `#${str}` : "";
}

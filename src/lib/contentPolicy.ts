export const ADULT_ACTIVITY_IDS: ReadonlySet<string> = new Set([
  "sex",
  "male-ejaculation",
  "female-orgasm",
]);

export const ADULT_STORAGE_KEY = "theworldnow:show18Plus";

export function isAdultActivity(id: string | null | undefined): boolean {
  return Boolean(id && ADULT_ACTIVITY_IDS.has(id));
}

import type { AccountContext, PreferenceValue } from "./accounts.ts";

/**
 * Progressive account setup (research idea 2).
 *
 * The account is created with three fields. This helper module owns the short
 * sequence of optional questions that follows, so the component stays about
 * layout and the order and payloads stay testable without a browser.
 */

export const ONBOARDING_STEPS = ["context", "genres", "format", "time", "digest"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const CONTEXTS: { id: AccountContext; label: string; hint: string }[] = [
  { id: "family", label: "Reading with kids", hint: "Shelves and digests shaped around read-aloud time." },
  { id: "solo", label: "Reading for myself", hint: "A reading list and reading run of your own." },
  { id: "both", label: "Both", hint: "Family shelves plus your own profile." },
];

export const PREFERRED_FORMATS = ["read", "listen", "both"] as const;
export type PreferredFormat = (typeof PREFERRED_FORMATS)[number];

export const READING_TIMES = ["under-10", "10-20", "over-20", "any"] as const;
export type ReadingTime = (typeof READING_TIMES)[number];

export function isOnboardingDone(prefs: Record<string, PreferenceValue> | null): boolean {
  return prefs?.onboarding_done === true;
}

/** A missing account read is not a reason to show the card; an empty answer is. */
export function shouldShowOnboarding(prefs: Record<string, PreferenceValue> | null): boolean {
  return prefs !== null && !isOnboardingDone(prefs);
}

export function nextOnboardingStep(step: OnboardingStep): OnboardingStep | null {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index >= 0 && index < ONBOARDING_STEPS.length - 1 ? ONBOARDING_STEPS[index + 1] : null;
}

export function isPreferredFormat(value: unknown): value is PreferredFormat {
  return typeof value === "string" && (PREFERRED_FORMATS as readonly string[]).includes(value);
}

export function isReadingTime(value: unknown): value is ReadingTime {
  return typeof value === "string" && (READING_TIMES as readonly string[]).includes(value);
}

/** Stored genre answers arrive as unknown JSON; keep only strings. */
export function storedGenres(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** A checkbox list of genres, capped so the home shelf stays a shelf. */
export function toggleGenre(selected: readonly string[], genre: string, max = 6): string[] {
  if (selected.includes(genre)) return selected.filter((item) => item !== genre);
  if (selected.length >= max) return [...selected];
  return [...selected, genre];
}

/** The preference patch for one onboarding answer. */
export function onboardingPrefs(input: {
  favoriteGenres?: readonly string[];
  preferredFormat?: PreferredFormat;
  readingTime?: ReadingTime;
  digest?: boolean;
}): Record<string, PreferenceValue> {
  const prefs: Record<string, PreferenceValue> = {};
  if (input.favoriteGenres !== undefined) {
    prefs.favorite_genres = [...new Set(input.favoriteGenres)];
  }
  if (input.preferredFormat !== undefined) prefs.preferred_format = input.preferredFormat;
  if (input.readingTime !== undefined) prefs.reading_time = input.readingTime;
  if (input.digest !== undefined) prefs.digest_optin = input.digest;
  return prefs;
}

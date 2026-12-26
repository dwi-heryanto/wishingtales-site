import type { PreferenceValue } from "./accounts.ts";
import { storedGenres } from "./onboarding.ts";
import { GENRES } from "./tiers.ts";

/**
 * Private reader profile helpers (research idea 10).
 *
 * The profile is visible only to the signed-in adult. These pure helpers own
 * the display name fallback, deterministic initials avatar, reading goal,
 * optional short line and the share-card view, so the component and the canvas
 * card cannot disagree about what is private.
 */

export const READING_GOALS = ["none", "15", "30", "60"] as const;
export type ReadingGoal = (typeof READING_GOALS)[number];

export const READING_GOAL_OPTIONS: { value: ReadingGoal; label: string }[] = [
  { value: "none", label: "No goal yet" },
  { value: "15", label: "15 minutes a week" },
  { value: "30", label: "30 minutes a week" },
  { value: "60", label: "60 minutes a week" },
];

export type AvatarTone = {
  background: string;
  color: string;
};

/**
 * Fixed warm tones for the initials avatar. Every pair clears WCAG AA against
 * the paper text (6.5:1 or better), independent of the reader theme, so the
 * avatar and the generated card keep the same identity in every mode.
 */
export const AVATAR_TONES: readonly AvatarTone[] = [
  { background: "#8f3d1f", color: "#f7f2ea" },
  { background: "#3e5a3d", color: "#f7f2ea" },
  { background: "#3c4b66", color: "#f7f2ea" },
  { background: "#65405a", color: "#f7f2ea" },
  { background: "#72501f", color: "#f7f2ea" },
  { background: "#2f5658", color: "#f7f2ea" },
];

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A stable avatar tone from the account id; no email or username enters the choice. */
export function avatarToneFor(id?: string): AvatarTone {
  const key = (id ?? "").trim();
  if (key.length === 0) return AVATAR_TONES[0];
  return AVATAR_TONES[hashString(key) % AVATAR_TONES.length];
}

/** A small, deterministic avatar: initials from the display name, then username, then email. */
export function initialsFor(name?: string, username?: string, email?: string): string {
  const source = (name ?? "").trim() || (username ?? "").trim() || (email ?? "").trim() || "Reader";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  const letters = source.replace(/[^\p{L}\p{N}]/gu, "");
  return (letters.slice(0, 2) || "R").toUpperCase();
}

export function isReadingGoal(value: unknown): value is ReadingGoal {
  return typeof value === "string" && (READING_GOALS as readonly string[]).includes(value);
}

export function readingGoalFor(prefs: Record<string, PreferenceValue> | null | undefined): ReadingGoal {
  return isReadingGoal(prefs?.reading_goal) ? prefs.reading_goal : "none";
}

export function readingGoalLabel(goal: ReadingGoal): string {
  return READING_GOAL_OPTIONS.find((option) => option.value === goal)?.label ?? "No goal yet";
}

/** The optional short line, trimmed; an empty string means "no line". */
export function profileLineFor(prefs: Record<string, PreferenceValue> | null | undefined): string {
  const value = prefs?.profile_line;
  return typeof value === "string" ? value.trim() : "";
}

/** Home genres, filtered to the closed vocabulary and capped at six. */
export function favoriteGenresFor(prefs: Record<string, PreferenceValue> | null | undefined): string[] {
  return storedGenres(prefs?.favorite_genres)
    .filter((genre) => (GENRES as readonly string[]).includes(genre))
    .slice(0, 6);
}

export type ProfileDraft = {
  profileLine: string;
  readingGoal: ReadingGoal;
  favoriteGenres: readonly string[];
};

/**
 * Only the fields the reader changed, so a stale form cannot overwrite a key
 * another device updated. Empty line, "none" and [] are real clear values.
 */
export function profilePatch(current: ProfileDraft, draft: ProfileDraft): Record<string, PreferenceValue> {
  const patch: Record<string, PreferenceValue> = {};
  const line = draft.profileLine.trim();
  if (line !== current.profileLine.trim()) patch.profile_line = line;
  if (draft.readingGoal !== current.readingGoal) patch.reading_goal = draft.readingGoal;
  const currentGenres = [...new Set(current.favoriteGenres)].slice(0, 6);
  const nextGenres = [...new Set(draft.favoriteGenres)].slice(0, 6);
  const sameGenres =
    currentGenres.length === nextGenres.length &&
    nextGenres.every((genre) => currentGenres.includes(genre));
  if (!sameGenres) patch.favorite_genres = nextGenres;
  return patch;
}

/** The year only: the share card never carries a precise join date. */
export function readerSinceYear(value?: string): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getUTCFullYear();
}

export type ProfileCard = {
  name: string;
  initials: string;
  tone: AvatarTone;
  genres: string[];
  goal: ReadingGoal;
  goalLabel: string;
  readerSinceYear: number | null;
};

/**
 * The share-card view. It deliberately has no email, username or short line:
 * the card is the only shareable artifact, and those stay private.
 */
export function profileCardFor(input: {
  id?: string;
  name?: string;
  createdAt?: string;
  prefs?: Record<string, PreferenceValue> | null;
}): ProfileCard {
  const name = input.name?.trim() || "Reader";
  const goal = readingGoalFor(input.prefs);
  return {
    name,
    initials: initialsFor(name),
    tone: avatarToneFor(input.id),
    genres: favoriteGenresFor(input.prefs),
    goal,
    goalLabel: goal === "none" ? "Reading at my own pace" : readingGoalLabel(goal),
    readerSinceYear: readerSinceYear(input.createdAt),
  };
}

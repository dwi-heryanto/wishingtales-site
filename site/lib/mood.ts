import { sentenceCount } from "./reading-level.ts";

/**
 * Mood and pace metadata (task 36): closed vocabularies derived from the story's
 * existing classifications, reading level and sentence length, so no content backfill
 * or model call is needed. New stories inherit values automatically at build time.
 */
export const MOOD_IDS = [
  "cozy",
  "funny",
  "spooky",
  "adventurous",
  "mysterious",
  "magical",
  "hopeful",
  "gentle",
] as const;
export type Mood = (typeof MOOD_IDS)[number];

export const MOODS: readonly { id: Mood; label: string; summary: string }[] = [
  { id: "cozy", label: "Cozy", summary: "Warm, familiar and close to home." },
  { id: "funny", label: "Funny", summary: "Built for laughs and silly turns." },
  { id: "spooky", label: "Spooky", summary: "A safe shiver, written for 8-12." },
  { id: "adventurous", label: "Adventurous", summary: "A journey, a quest or a brave crossing." },
  { id: "mysterious", label: "Mysterious", summary: "A puzzle or a clue to follow." },
  { id: "magical", label: "Magical", summary: "Impossible things treated as ordinary." },
  { id: "hopeful", label: "Hopeful", summary: "Courage, friendship or wonder at the centre." },
  { id: "gentle", label: "Gentle", summary: "Quiet pacing and a soft landing." },
];

export const PACE_IDS = ["gentle", "steady", "brisk"] as const;
export type Pace = (typeof PACE_IDS)[number];

export const PACES: readonly { id: Pace; label: string; summary: string }[] = [
  { id: "gentle", label: "Gentle pace", summary: "Short sentences and room to breathe." },
  { id: "steady", label: "Steady pace", summary: "A comfortable, even rhythm." },
  { id: "brisk", label: "Brisk pace", summary: "Longer sentences and a quicker current." },
];

export function isMood(value: unknown): value is Mood {
  return typeof value === "string" && (MOOD_IDS as readonly string[]).includes(value);
}

export function isPace(value: unknown): value is Pace {
  return typeof value === "string" && (PACE_IDS as readonly string[]).includes(value);
}

export function moodLabel(id: Mood): string {
  return MOODS.find((mood) => mood.id === id)?.label ?? id;
}

export function paceLabel(id: Pace): string {
  return PACES.find((pace) => pace.id === id)?.label ?? id;
}

export function deriveMoods(entry: { genres: readonly string[]; themes: readonly string[] }): Mood[] {
  const found = new Set<Mood>();
  if (entry.themes.includes("home") || entry.genres.includes("slice of life") || entry.genres.includes("family")) {
    found.add("cozy");
  }
  if (entry.genres.includes("funny")) found.add("funny");
  if (entry.genres.includes("spooky")) found.add("spooky");
  if (entry.genres.includes("adventure") || entry.genres.includes("quest")) found.add("adventurous");
  if (entry.genres.includes("mystery")) found.add("mysterious");
  if (
    entry.genres.includes("fantasy") ||
    entry.genres.includes("everyday magic") ||
    entry.genres.includes("myth and legend")
  ) {
    found.add("magical");
  }
  if (["courage", "friendship", "wonder"].some((theme) => entry.themes.includes(theme))) {
    found.add("hopeful");
  }
  if (["slice of life", "animal story", "folk tale"].some((genre) => entry.genres.includes(genre))) {
    found.add("gentle");
  }
  if (found.size === 0) found.add("hopeful");
  return MOOD_IDS.filter((id) => found.has(id));
}

/**
 * Pace from average words per sentence. Thresholds sit at the quartiles measured on
 * the children's corpus (median about 7.9 words per sentence), so the three bands are
 * populated instead of collapsing into one.
 */
export function derivePace(body: string): Pace {
  const words = body.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g)?.length ?? 0;
  if (words === 0) return "steady";
  const average = words / sentenceCount(body);
  if (average <= 7.4) return "gentle";
  if (average <= 8.6) return "steady";
  return "brisk";
}

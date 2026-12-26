/**
 * A build-time reading-level estimate, computed from the story body.
 *
 * This is a comfort band, not a grade placement or a licensed Lexile score: the
 * Flesch-Kincaid grade is derived from average sentence length and syllable count,
 * then collapsed into three friendly labels a parent can use as a filter. A story
 * may override the estimate with an explicit `readingLevel` frontmatter field when
 * an editor has read it and disagrees.
 */

export const READING_LEVEL_IDS = ["gentle", "steady", "confident"] as const;
export type ReadingLevel = (typeof READING_LEVEL_IDS)[number];

export type ReadingLevelInfo = {
  id: ReadingLevel;
  /** Friendly label shown on cards and filter chips. */
  label: string;
  /** One sentence explaining the band, for the filter hint. */
  summary: string;
};

export const READING_LEVELS: readonly ReadingLevelInfo[] = [
  {
    id: "gentle",
    label: "Gentle start",
    summary: "Shorter sentences and simpler words.",
  },
  {
    id: "steady",
    label: "Steady reader",
    summary: "Everyday sentences and a comfortable vocabulary.",
  },
  {
    id: "confident",
    label: "Confident reader",
    summary: "Longer sentences and richer words.",
  },
];

/* Calibrated on the published corpus after quote-aware sentence counting and
   syllable corrections: roughly 40% gentle, 31% steady, 29% confident. */
const FLESCH_KINCAID_GENTLE_MAX = 1.9;
const FLESCH_KINCAID_STEADY_MAX = 2.4;

export function isReadingLevel(value: unknown): value is ReadingLevel {
  return typeof value === "string" && (READING_LEVEL_IDS as readonly string[]).includes(value);
}

export function readingLevelInfo(id: ReadingLevel): ReadingLevelInfo {
  return READING_LEVELS.find((level) => level.id === id) ?? READING_LEVELS[1];
}

/** Keep prose words; strip markdown punctuation and link targets before counting. */
function proseText(body: string): string {
  return body
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Heuristic English syllable count, the usual Flesch-Kincaid approximation.
 * Handles the endings that dominate children's prose: syllabic -ed (wanted,
 * started), syllabic -es after sibilants (boxes, wishes), consonant -le
 * (little, table, people) and the silent final e that must not add a syllable.
 */
export function syllableCount(word: string): number {
  const cleaned = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!cleaned) return 1;
  if (cleaned.length <= 3) return 1;
  let base = cleaned;
  let extras = 0;
  if (/[^aeiouy]le$/.test(base)) {
    // Syllabic -le (little, table, people): count it, then strip it so its mute
    // e is not counted a second time.
    extras = 1;
    base = base.slice(0, -2);
  } else if (/[td]ed$/.test(base)) {
    /* wanted, started, lifted: -ed is its own syllable, keep the e. */
  } else if (/ed$/.test(base)) {
    /* walked, hoped, played: -ed is silent. */
    base = base.slice(0, -2);
  } else if (/es$/.test(base)) {
    if (!/(?:[sxzcg]|ch|sh)es$/.test(base)) {
      /* makes, hopes, leaves: -es is silent; after a sibilant it is a syllable. */
      base = base.slice(0, -2);
    }
  } else if (/e$/.test(base)) {
    base = base.slice(0, -1);
  }
  const groups = base.match(/[aeiouy]{1,2}/g);
  return Math.max(1, (groups ? groups.length : 0) + extras);
}

/** Count sentences, including dialogue closed with a quote after terminal punctuation. */
export function sentenceCount(text: string): number {
  // Common abbreviations are not sentence endings.
  const guarded = text.replace(/\b(Mr|Mrs|Ms|Dr|St|Prof|Sr|Jr)\./gi, "$1\u2022");
  const parts = guarded
    .split(/[.!?]+["'”’)\]]*(?=\s|$)/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[A-Za-z0-9]/.test(sentence));
  return Math.max(1, parts.length);
}

/** Returns null when the body has no words to measure. */
export function fleschKincaidGrade(body: string): number | null {
  const text = proseText(body);
  const words = text.match(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g) ?? [];
  if (words.length === 0) return null;
  const sentences = sentenceCount(text);
  const syllables = words.reduce((total, word) => total + syllableCount(word), 0);
  const grade = 0.39 * (words.length / sentences) + 11.8 * (syllables / words.length) - 15.59;
  return Math.max(0, Math.round(grade * 10) / 10);
}

export function readingLevelForBody(body: string): ReadingLevel {
  const grade = fleschKincaidGrade(body);
  if (grade === null) return "steady";
  if (grade <= FLESCH_KINCAID_GENTLE_MAX) return "gentle";
  if (grade <= FLESCH_KINCAID_STEADY_MAX) return "steady";
  return "confident";
}

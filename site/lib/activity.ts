import type { Entry } from "./content.ts";

/**
 * Word search and discussion prompts for the printable activity pack (task 26).
 * Deterministic from the story text and slug, so a rebuild produces the same
 * puzzle and tests can verify it.
 */

const STOPWORDS = new Set(
  (
    "about after again against all also always am an and any are around as at back be because been before being " +
    "between both but by can could did do does doing down during each even ever every few first for from further " +
    "had has have having he her here hers herself him himself his how i if in into is it its itself just last like " +
    "made make many may me might more most much must my myself never next no nor not now of off on once one only or " +
    "other our ours ourselves out over own said same saw say says see she should so some such than that the their " +
    "theirs them themselves then there these they this those though through to too two under until up upon us very " +
    "was way we well were what when where which while who whom why will with within without would yes yet you your " +
    "yours yourself yourselves something anything everything nothing someone anyone everyone went came"
  ).split(" "),
);

const WORD = /[A-Za-z][A-Za-z'-]*/g;

function normaliseWord(value: string): string | null {
  const clean = value.toLowerCase().replace(/'s$/, "").replace(/[^a-z]/g, "");
  if (clean.length < 4 || clean.length > 10) return null;
  if (STOPWORDS.has(clean)) return null;
  return clean;
}

/** Pick up to `count` spelling words from the story body and title. */
export function selectStoryWords(body: string, title: string, count = 6): string[] {
  const counts = new Map<string, number>();
  for (const match of body.matchAll(WORD)) {
    const word = normaliseWord(match[0]);
    if (word) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  for (const match of title.matchAll(WORD)) {
    const word = normaliseWord(match[0]);
    if (word) counts.set(word, (counts.get(word) ?? 0) + 3);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([word]) => word.toUpperCase());
}

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
] as const;

export type WordPlacement = { word: string; row: number; col: number; direction: string };

export type WordSearch = {
  size: number;
  /** Rows of single uppercase letters. */
  grid: string[][];
  /** Words placed in the grid, in grid order of placement. */
  words: string[];
  placements: WordPlacement[];
  unplaced: string[];
};

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: { value: number }): number {
  let x = state.value || 0x9e3779b9;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.value = x >>> 0;
  return state.value / 0x100000000;
}

function directionName(dr: number, dc: number): string {
  if (dr === 0) return "across";
  if (dc === 0) return "down";
  return dr === 1 ? "diagonally down-right" : "diagonally up-right";
}

/** Place words forward in a seeded grid; words that cannot fit stay unplaced. */
export function buildWordSearch(words: string[], size = 12, seed = "wishingtales"): WordSearch {
  const grid: Array<Array<string | null>> = Array.from({ length: size }, () => Array<string | null>(size).fill(null));
  const random = { value: hashSeed(seed) };
  const placements: WordPlacement[] = [];
  const placed: string[] = [];
  const unplaced: string[] = [];

  for (const raw of words) {
    const word = raw.toUpperCase().replace(/[^A-Z]/g, "");
    if (word.length < 3 || word.length > size) {
      if (word) unplaced.push(word);
      continue;
    }
    let done = false;
    for (let attempt = 0; attempt < 500 && !done; attempt += 1) {
      const [dr, dc] = DIRECTIONS[Math.floor(nextRandom(random) * DIRECTIONS.length)];
      const minRow = dr < 0 ? (word.length - 1) * -dr : 0;
      const maxRow = dr > 0 ? size - 1 - (word.length - 1) * dr : size - 1;
      const minCol = dc < 0 ? (word.length - 1) * -dc : 0;
      const maxCol = dc > 0 ? size - 1 - (word.length - 1) * dc : size - 1;
      if (maxRow < minRow || maxCol < minCol) continue;
      const row = minRow + Math.floor(nextRandom(random) * (maxRow - minRow + 1));
      const col = minCol + Math.floor(nextRandom(random) * (maxCol - minCol + 1));
      let fits = true;
      for (let index = 0; index < word.length; index += 1) {
        const cell = grid[row + dr * index][col + dc * index];
        if (cell !== null && cell !== word[index]) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;
      for (let index = 0; index < word.length; index += 1) {
        grid[row + dr * index][col + dc * index] = word[index];
      }
      placements.push({
        word,
        row: row + 1,
        col: col + 1,
        direction: directionName(dr, dc),
      });
      placed.push(word);
      done = true;
    }
    if (!done) unplaced.push(word);
  }

  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const filled = grid.map((row) =>
    row.map((cell) => {
      if (cell !== null) return cell;
      return letters[Math.floor(nextRandom(random) * letters.length)];
    }),
  );

  return { size, grid: filled, words: placed, placements, unplaced };
}

/** Four open-ended prompts that work for any story without inventing plot details. */
export function activityPrompts(title: string): string[] {
  return [
    `Before you read “${title}”, what did the title make you expect? What surprised you instead?`,
    "Which character made the biggest choice? What would you have done in their place?",
    "Which sentence would you read aloud to a friend? Why did it stand out?",
    "What do you think happens next, after the last page?",
  ];
}

export type ActivityPack = {
  entry: Entry;
  words: string[];
  search: WordSearch;
  prompts: string[];
};

export function activityPackFor(entry: Entry): ActivityPack {
  const words = selectStoryWords(entry.body, entry.title, 6);
  const search = buildWordSearch(words, 12, entry.slug);
  return {
    entry,
    words: search.words,
    search,
    prompts: activityPrompts(entry.title),
  };
}

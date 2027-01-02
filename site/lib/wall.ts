import type { Entry } from "./content.ts";
import { TIME_FILTERS, inTimeFilter } from "./reading-time.ts";
import { MOOD_IDS, isMood, isPace, moodLabel, paceLabel } from "./mood.ts";
import { READING_LEVEL_IDS, readingLevelInfo } from "./reading-level.ts";
import { INTENSITIES, type Intensity } from "./warnings.ts";

/**
 * The browse wall's state and matching rules, kept out of the component and free of
 * Node imports so the client bundle cannot pull `site/lib/content.ts` (which reads the
 * filesystem) in by accident. `import type` is erased, so the Entry type is safe here.
 */

export const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "shortest", label: "Shortest first" },
  { id: "title", label: "Title A to Z" },
] as const;

export type SortId = (typeof SORTS)[number]["id"];

export type WallState = {
  q: string;
  /** A TIME_FILTERS id, or "" for every length. */
  time: string;
  /** A primary or secondary genre id, or "". */
  genre: string;
  /** A theme slug, or "". */
  theme: string;
  /** An ADR-0018 intensity, or "" for every grade. Only meaningful on gated walls. */
  intensity: string;
  /** A reading-level band id, or "" for every level. */
  level: string;
  /** A mood id, or "". */
  mood: string;
  /** A pace id, or "". */
  pace: string;
  sort: SortId;
};

export const EMPTY_WALL: WallState = {
  q: "",
  time: "",
  genre: "",
  theme: "",
  intensity: "",
  level: "",
  mood: "",
  pace: "",
  sort: "newest",
};

/** Read the wall's state from a location.search string. Unknown values fall back. */
export function readWallState(search: string): WallState {
  const params = new URLSearchParams(search);
  const time = params.get("time") ?? "";
  const intensity = params.get("intensity") ?? "";
  const level = params.get("level") ?? "";
  const mood = params.get("mood") ?? "";
  const pace = params.get("pace") ?? "";
  const sort = params.get("sort") ?? "";
  return {
    q: params.get("q") ?? "",
    time: TIME_FILTERS.some((filter) => filter.id === time) ? time : "",
    genre: params.get("genre") ?? "",
    theme: params.get("theme") ?? "",
    intensity: (INTENSITIES as readonly string[]).includes(intensity) ? intensity : "",
    level: (READING_LEVEL_IDS as readonly string[]).includes(level) ? level : "",
    mood: isMood(mood) ? mood : "",
    pace: isPace(pace) ? pace : "",
    sort: (SORTS.some((option) => option.id === sort) ? sort : "newest") as SortId,
  };
}

/** Serialise only what differs from the default, so a clean wall has a clean URL. */
export function writeWallState(state: WallState): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.time) params.set("time", state.time);
  if (state.genre) params.set("genre", state.genre);
  if (state.theme) params.set("theme", state.theme);
  if (state.intensity) params.set("intensity", state.intensity);
  if (state.level) params.set("level", state.level);
  if (state.mood) params.set("mood", state.mood);
  if (state.pace) params.set("pace", state.pace);
  if (state.sort !== "newest") params.set("sort", state.sort);
  return params.toString();
}

/** Lowercase without accents, so "Bremen" and "bremen" and "Brémén" agree. */
export function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * What a search matches: the title, the summary, every genre, every theme's title (not
 * its slug), the tale a classic retells, and the series it belongs to. `sourceTale` is
 * the field that lets a search for a tale's own name — "Aladdin" — find the classic
 * that retells it, even where its display title does not carry that name.
 */
export function searchText(
  entry: Entry,
  seriesTitle: string | undefined,
  themeTitles: Map<string, string>,
): string {
  return normalise(
    [
      entry.title,
      entry.summary,
      entry.genres.join(" "),
      entry.themes.map((slug) => themeTitles.get(slug) ?? slug).join(" "),
      entry.sourceTale,
      seriesTitle,
      readingLevelInfo(entry.readingLevel).label,
      MOOD_IDS.filter((mood) => entry.moods.includes(mood)).map((mood) => moodLabel(mood)),
      paceLabel(entry.pace),
      entry.kind === "classic" ? "retold classic" : "original story",
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export function matchesWall(entry: Entry, state: WallState, haystack: string): boolean {
  if (state.q.trim() && !haystack.includes(normalise(state.q.trim()))) return false;
  const time = TIME_FILTERS.find((filter) => filter.id === state.time);
  if (time && !inTimeFilter(time, entry.readingTime)) return false;
  if (state.genre && !entry.genres.some((genre) => genre === state.genre)) return false;
  if (state.theme && !entry.themes.includes(state.theme)) return false;
  // An entry without a grade (a kids story on a shared wall, or an ungraded
  // fixture) matches only the unfiltered state: the filter narrows, never guesses.
  if (state.intensity && entry.intensity !== state.intensity) return false;
  if (state.level && entry.readingLevel !== state.level) return false;
  if (state.mood && !(entry.moods as readonly string[]).includes(state.mood)) return false;
  if (state.pace && entry.pace !== state.pace) return false;
  return true;
};

/**
 * The wall's order. Newest first is the wall's default — the reader's override — while the
 * shelves themselves sort by rating per ADR-0005 (`byRatingThenRecency`). The two are
 * deliberately different surfaces: "what is new" and "what is best" are different questions.
 */
export function sortEntries(entries: Entry[], sort: SortId): Entry[] {
  const copy = [...entries];
  if (sort === "shortest") {
    return copy.sort((a, b) => a.readingTime - b.readingTime || a.title.localeCompare(b.title));
  }
  if (sort === "title") {
    return copy.sort((a, b) => a.title.localeCompare(b.title));
  }
  return copy.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.title.localeCompare(b.title));
}

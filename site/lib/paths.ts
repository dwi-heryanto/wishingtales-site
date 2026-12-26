import type { Entry } from "./content.ts";

export type ReadingPath = {
  slug: string;
  title: string;
  eyebrow: string;
  summary: string;
  body: string;
  /** Story slugs in reading order. Missing entries are skipped at build time. */
  entries: readonly string[];
};

/**
 * Curated routes through the library: a short sequence with a beginning, a middle
 * and a natural next step, instead of an open wall of stories. Paths only reference
 * published children's stories in production; the fixture content resolves the
 * classics path partially so the build and browser checks still exercise the route.
 */
export const READING_PATHS: readonly ReadingPath[] = [
  {
    slug: "start-the-lantern-keepers",
    title: "Start The Lantern Keepers",
    eyebrow: "Reading path · Series",
    summary: "Six nights on one harbour, in order from the first night.",
    body: "A lighthouse, a storm, and the people who keep the light going. Begin at Part 1 and follow the harbour through all six parts. Each part is about ten minutes, so the whole path fits a week of bedtimes.",
    entries: [
      "the-first-night",
      "the-second-night-a-light-for-the-lost",
      "the-gull-that-would-not-leave",
      "nell-and-the-brass-key",
      "the-boat-that-wasnt-there",
      "the-knock-below-the-lamp-room",
    ],
  },
  {
    slug: "three-cozy-nights",
    title: "Cozy nights",
    eyebrow: "Reading path · Wind-down",
    summary: "Four quiet, warm stories for the end of the day.",
    body: "No monsters, no cliffhangers: just small kitchens, familiar streets and the gentle business of coming home. These four stories all sit at about nine minutes, which makes them easy to read aloud before lights out.",
    entries: [
      "the-apricot-jam-under-the-stairs",
      "the-window-box-that-bloomed-at-midnight",
      "nine-pigeons-on-the-bakery-roof",
      "the-fox-who-waited-for-snow",
    ],
  },
  {
    slug: "spooky-but-safe",
    title: "Spooky but safe",
    eyebrow: "Reading path · Gentle scares",
    summary: "Four spooky stories with brave endings, written for ages 8-12.",
    body: "A creaking hallway, a humming house, a bell under the bed. These stories reach for a shiver but always land somewhere steady, with a child who keeps their footing. Good for readers who want a little suspense without the nightmares.",
    entries: [
      "the-whispering-coat",
      "the-hallway-that-kept-the-rain",
      "the-house-that-hums-at-night",
      "the-bell-that-rang-under-the-bed",
    ],
  },
  {
    slug: "maps-for-lost-things",
    title: "Maps for Lost Things",
    eyebrow: "Reading path · Series",
    summary: "Six maps, six small mysteries, one patient series.",
    body: "Each part of Maps for Lost Things begins with a map and a question, and each answer leads a little further from the front door. Read them in order to watch the neighbourhood, and the maps, grow.",
    entries: [
      "the-map-of-courage",
      "the-map-of-night",
      "the-map-of-the-missing-note",
      "the-map-of-the-wrong-tuesday",
      "the-map-of-the-second-shadow",
      "the-map-of-the-borrowed-kite",
    ],
  },
  {
    slug: "classics-in-an-evening",
    title: "Classics in an evening",
    eyebrow: "Reading path · Retold classics",
    summary: "Five familiar tales retold in new words for one sitting.",
    body: "Mulan, a princess with a golden ball, an emperor with no coat. Each of these classics has been retold from a public-domain source and checked for the age band; read them in any order, or follow the list from the first story to the last.",
    entries: [
      "the-ballad-of-mulan",
      "cinderella",
      "the-emperors-new-clothes",
      "the-fisherman-and-his-wife",
      "the-legend-of-sleepy-hollow",
    ],
  },
  {
    slug: "a-goat-and-a-village",
    title: "A goat and a village",
    eyebrow: "Reading path · Funny",
    summary: "Four village comedies about a goat with no restraint.",
    body: "One goat, one long-suffering village, and an appetite that cannot be reasoned with. These four short comedies stand alone, so you can start anywhere, but reading them together makes the running joke land harder.",
    entries: [
      "the-goat-who-ate-the-weather-vane",
      "the-goat-who-joined-the-brass-band",
      "the-goat-who-ate-the-moon",
      "the-goat-who-ate-the-school-play",
    ],
  },
];

export function pathBySlug(slug: string): ReadingPath | undefined {
  return READING_PATHS.find((path) => path.slug === slug);
}

/** Resolve a path's slugs against the available entries, preserving reading order. */
export function entriesForPath(path: ReadingPath, entries: Entry[]): Entry[] {
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  return path.entries
    .map((slug) => bySlug.get(slug))
    .filter((entry): entry is Entry => entry !== undefined);
}

export type PathProgress = {
  done: number;
  total: number;
  percent: number;
  nextSlug: string | null;
  complete: boolean;
};

/** Progress for an ordered list of slugs; unknown or duplicate done slugs are ignored. */
export function pathProgress(orderedSlugs: readonly string[], doneSlugs: readonly string[]): PathProgress {
  const known = new Set(orderedSlugs);
  const doneSet = new Set(doneSlugs.filter((slug) => known.has(slug)));
  const done = doneSet.size;
  const total = orderedSlugs.length;
  const nextSlug = orderedSlugs.find((slug) => !doneSet.has(slug)) ?? null;
  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    nextSlug,
    complete: total > 0 && done === total,
  };
}

export const PATH_PROGRESS_PREFIX = "wt:path:";

export function readPathProgress(slug: string): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PATH_PROGRESS_PREFIX + slug) ?? "null");
    return Array.isArray(raw) ? raw.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

export function writePathProgress(slug: string, doneSlugs: string[]): void {
  try {
    localStorage.setItem(PATH_PROGRESS_PREFIX + slug, JSON.stringify(doneSlugs));
  } catch {
    /* private mode: progress still lives in memory for this view */
  }
}

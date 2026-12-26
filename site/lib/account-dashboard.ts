/**
 * Pure data helpers for the signed-in account dashboard.
 *
 * The dashboard reads two sources: the account's synced state from `/api/sync`
 * (progress and favourites) and the reader's local state (`wt:stats`,
 * `wt:favorites`, `wt:shelves`, `wt:path:*`). These helpers keep the joining
 * rules testable without a browser. They never write.
 */

export type AccountEntry = {
  slug: string;
  title: string;
  url: string;
  cover: string;
  coverAlt: string;
  readingTime: number;
};

export type LocalProgressEntry = {
  pct: number;
  at: number;
  title: string;
  url: string;
};

export type ServerProgressEntry = {
  position: number;
  completed: boolean;
};

export type ContinueItem = {
  slug: string;
  title: string;
  url: string;
  pct: number;
  minutesLeft: number | null;
};

export type PathLike = {
  slug: string;
  title: string;
  entries: readonly string[];
};

export type PathProgressLike = {
  done: number;
  total: number;
  percent: number;
  nextSlug: string | null;
  complete: boolean;
};

export type PathSummary = PathProgressLike & {
  slug: string;
  title: string;
  nextTitle: string | null;
};

const CONTEXT_LABELS: Record<string, string> = {
  family: "Reading with kids",
  solo: "Reading for myself",
  both: "Family and solo reading",
};

export function contextLabel(context?: string): string {
  return (context && CONTEXT_LABELS[context]) || "Reader account";
}

/**
 * "Carry on reading" across devices.
 *
 * A local entry carries the title and URL the shelf already renders; a
 * server-only entry is resolved against the build-time story list. The higher
 * of the two positions wins, so a phone can advance a story the laptop has
 * open. A completed story, an unknown slug, a position below 3% and a story
 * already at 95% or more are left out.
 */
export function mergeContinueReading(
  local: Record<string, LocalProgressEntry>,
  server: Record<string, ServerProgressEntry>,
  entries: AccountEntry[],
  limit = 3,
): ContinueItem[] {
  const known = new Map(entries.map((entry) => [entry.slug, entry]));
  const merged = new Map<string, { pct: number; at: number; title: string; url: string; readingTime: number | null }>();

  for (const [slug, entry] of Object.entries(local)) {
    const story = known.get(slug);
    // The account page carries the children's corpus. A gated or removed slug
    // stays out of this list instead of becoming an unlabelled link.
    if (!story) continue;
    const pct = Number.isFinite(entry.pct) ? Math.max(0, Math.min(100, Math.round(entry.pct))) : 0;
    merged.set(slug, {
      pct,
      at: Number.isFinite(entry.at) ? entry.at : 0,
      title: story.title,
      url: story.url,
      readingTime: story.readingTime,
    });
  }

  for (const [slug, state] of Object.entries(server)) {
    const story = known.get(slug);
    if (!story) continue;
    const pct = state.completed ? 100 : Math.round(Math.max(0, Math.min(1, state.position)) * 100);
    const existing = merged.get(slug);
    if (existing) {
      if (pct > existing.pct) existing.pct = pct;
      continue;
    }
    merged.set(slug, {
      pct,
      at: 0,
      title: story.title,
      url: story.url,
      readingTime: story.readingTime,
    });
  }

  return [...merged.entries()]
    .map(([slug, item]) => ({ slug, ...item }))
    .filter((item) => item.pct >= 3 && item.pct < 95)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      url: item.url,
      pct: item.pct,
      minutesLeft:
        item.readingTime === null
          ? null
          : Math.max(1, Math.round((item.readingTime * (100 - item.pct)) / 100)),
    }));
}

/**
 * The started reading paths, active first. A path with no completed story is
 * not "started" and does not belong on the dashboard.
 */
export function summarizePaths(
  paths: readonly PathLike[],
  progressFor: (slug: string) => string[],
  entries: AccountEntry[],
  limit = 2,
): PathSummary[] {
  const known = new Map(entries.map((entry) => [entry.slug, entry]));
  return paths
    .map((path) => {
      // Mirror the path page: only entries this build resolved count toward the
      // total, so a fixture path with a missing story is not shown as unfinished.
      const slugs = path.entries.filter((slug) => known.has(slug));
      const doneSlugs = new Set(progressFor(path.slug).filter((slug) => slugs.includes(slug)));
      const done = doneSlugs.size;
      const total = slugs.length;
      const nextSlug = slugs.find((slug) => !doneSlugs.has(slug)) ?? null;
      return {
        slug: path.slug,
        title: path.title,
        done,
        total,
        percent: total === 0 ? 0 : Math.round((done / total) * 100),
        nextSlug,
        nextTitle: nextSlug ? (known.get(nextSlug)?.title ?? null) : null,
        complete: total > 0 && done === total,
      };
    })
    .filter((path) => path.done > 0)
    .sort((a, b) => {
      if (a.complete !== b.complete) return a.complete ? 1 : -1;
      return b.percent - a.percent;
    })
    .slice(0, limit);
}

/** The union of account and device favourites, so a just-merged heart is not missed. */
export function mergedFavoriteCount(local: readonly string[], server: readonly string[]): number {
  return new Set([...local, ...server]).size;
}

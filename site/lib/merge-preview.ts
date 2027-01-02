/**
 * Pure helpers for the guest-to-account merge preview.
 *
 * The preview runs before `/api/sync` writes anything: it compares the reading
 * already on this device with the account's copy and shows the counts that
 * will result. The real merge still happens in the Worker (ADR-0016), so these
 * helpers only describe it and never decide the stored result.
 */

export type LocalReadingProgress = Record<string, { pct: number }>;
export type ServerReadingProgress = Record<string, { position: number; completed: boolean }>;

export type ReadingCounts = {
  favorites: number;
  inProgress: number;
};

export type MergePreview = {
  local: ReadingCounts;
  account: ReadingCounts | null;
  merged: ReadingCounts | null;
};

function inProgressLocal(progress: LocalReadingProgress): number {
  let count = 0;
  for (const entry of Object.values(progress)) {
    const pct = Number(entry?.pct);
    if (Number.isFinite(pct) && pct > 0 && pct < 95) count += 1;
  }
  return count;
}

function inProgressServer(progress: ServerReadingProgress): number {
  let count = 0;
  for (const entry of Object.values(progress)) {
    if (!entry?.completed && Number.isFinite(entry?.position) && entry.position > 0 && entry.position < 0.95) {
      count += 1;
    }
  }
  return count;
}

function mergedInProgress(
  local: LocalReadingProgress,
  server: ServerReadingProgress,
): number {
  const keys = new Set([...Object.keys(local), ...Object.keys(server)]);
  let count = 0;
  for (const slug of keys) {
    const localPct = Number(local[slug]?.pct);
    const serverEntry = server[slug];
    const serverPct = serverEntry
      ? serverEntry.completed
        ? 100
        : Math.max(0, Math.min(1, Number(serverEntry.position))) * 100
      : 0;
    const pct = Math.max(Number.isFinite(localPct) ? localPct : 0, serverPct);
    if (pct > 0 && pct < 95) count += 1;
  }
  return count;
}

/**
 * Compare this device's favourites and open stories with the account's. A
 * missing server state (`null`) means the preview could not read the account;
 * the caller can still offer the merge, but must not claim a merged total.
 */
export function buildMergePreview(
  localProgress: LocalReadingProgress,
  localFavorites: readonly string[],
  server: { progress: ServerReadingProgress; favorites: readonly string[] } | null,
): MergePreview {
  const local: ReadingCounts = {
    favorites: new Set(localFavorites).size,
    inProgress: inProgressLocal(localProgress),
  };
  if (!server) return { local, account: null, merged: null };
  const account: ReadingCounts = {
    favorites: new Set(server.favorites).size,
    inProgress: inProgressServer(server.progress),
  };
  const merged: ReadingCounts = {
    favorites: new Set([...localFavorites, ...server.favorites]).size,
    inProgress: mergedInProgress(localProgress, server.progress),
  };
  return { local, account, merged };
}

/** One quiet sentence for the guest form, or null when there is nothing to carry. */
export function describeLocalReading(counts: ReadingCounts): string | null {
  const parts: string[] = [];
  if (counts.favorites > 0) {
    parts.push(`${counts.favorites} saved ${counts.favorites === 1 ? "story" : "stories"}`);
  }
  if (counts.inProgress > 0) {
    parts.push(`${counts.inProgress} ${counts.inProgress === 1 ? "story" : "stories"} in progress`);
  }
  if (parts.length === 0) return null;
  return `This device has ${parts.join(" and ")}.`;
}

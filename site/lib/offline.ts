/**
 * Offline story saving (PWA): page HTML, its same-origin assets and the narration MP3
 * go into Cache Storage under versioned cache names the service worker reads. The
 * saved list is localStorage (`wt:offline`); nothing is uploaded and no server is
 * involved.
 */

/** Bump this with the service worker's cache names when a cache layout changes. */
export const OFFLINE_VERSION = 1;
export const OFFLINE_PAGES_CACHE = `wt-offline-pages-v${OFFLINE_VERSION}`;
export const OFFLINE_ASSETS_CACHE = `wt-offline-assets-v${OFFLINE_VERSION}`;
export const OFFLINE_AUDIO_CACHE = `wt-offline-audio-v${OFFLINE_VERSION}`;
export const OFFLINE_KEY = "wt:offline";
export const OFFLINE_EVENT = "wt:offline-changed";

export type OfflineRecord = {
  version: number;
  slug: string;
  title: string;
  url: string;
  audioUrl?: string;
  savedAt: number;
};

function isOfflineRecord(value: unknown): value is OfflineRecord {
  if (!value || typeof value !== "object") return false;
  if (!("version" in value) || value.version !== OFFLINE_VERSION) return false;
  if (!("slug" in value) || typeof value.slug !== "string" || value.slug.length === 0) return false;
  if (!("title" in value) || typeof value.title !== "string" || value.title.length === 0) return false;
  if (!("url" in value) || typeof value.url !== "string" || !value.url.startsWith("/") || value.url.startsWith("//")) {
    return false;
  }
  if (!("savedAt" in value) || typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt)) return false;
  if ("audioUrl" in value && value.audioUrl !== undefined && typeof value.audioUrl !== "string") return false;
  return true;
}

export function readOfflineRecords(): OfflineRecord[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(OFFLINE_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const records: OfflineRecord[] = [];
    for (const item of raw) {
      if (!isOfflineRecord(item) || seen.has(item.slug)) continue;
      seen.add(item.slug);
      records.push(item);
    }
    return records;
  } catch {
    return [];
  }
}

export function writeOfflineRecords(records: OfflineRecord[]): void {
  try {
    localStorage.setItem(OFFLINE_KEY, JSON.stringify(records));
  } catch {
    /* private mode — the cache still has the files, the list just does not persist */
  }
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(OFFLINE_EVENT));
  } catch {
    /* no window */
  }
}

export function isStoryOffline(slug: string): boolean {
  return readOfflineRecords().some((record) => record.slug === slug);
}

function assetPath(raw: string | null, base: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, base);
    if (url.origin !== window.location.origin) return null;
    if (!/^\/(?:_next\/static|covers|icons)\//.test(url.pathname)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

/** Cache the page HTML, every static asset it needs (including CSS fonts/images) and the MP3. */
export async function saveStoryOffline(input: {
  slug: string;
  title: string;
  url: string;
  audioUrl?: string;
}): Promise<OfflineRecord> {
  if (typeof caches === "undefined") throw new Error("Offline storage is unavailable");
  const pages = await caches.open(OFFLINE_PAGES_CACHE);
  const assets = await caches.open(OFFLINE_ASSETS_CACHE);

  const pageResponse = await fetch(input.url, { cache: "reload", credentials: "same-origin" });
  if (!pageResponse.ok) throw new Error("Could not fetch the story page");
  const html = await pageResponse.clone().text();

  let storedPage = false;
  let storedAudio = false;
  try {
    await pages.put(input.url, pageResponse);
    storedPage = true;

    const assetPaths = new Set<string>();
    const addAsset = (raw: string | null, base = window.location.origin) => {
      const path = assetPath(raw, base);
      if (path) assetPaths.add(path);
    };
    for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) addAsset(match[1]);
    // React renders the attribute as `srcSet` (capital S) — match it case-insensitively.
    for (const match of html.matchAll(/srcset="([^"]+)"/gi)) {
      for (const candidate of match[1].split(",")) addAsset(candidate.trim().split(/\s+/)[0]);
    }
    // Flight/inline script data can name chunks that have no src attribute in the HTML.
    for (const match of html.matchAll(/\/_next\/static\/[A-Za-z0-9_./-]+/g)) addAsset(match[0]);

    const cssPaths = [...assetPaths].filter((path) => path.split("?")[0].endsWith(".css"));
    for (const cssPath of cssPaths) {
      const response = await fetch(cssPath, { cache: "reload" });
      if (!response.ok) continue;
      const css = await response.clone().text();
      await assets.put(cssPath, response);
      for (const match of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
        addAsset(match[2], new URL(cssPath, window.location.origin).href);
      }
    }
    for (const assetPathValue of assetPaths) {
      if (cssPaths.includes(assetPathValue)) continue;
      const response = await fetch(assetPathValue, { cache: "reload" });
      if (response.ok) await assets.put(assetPathValue, response);
    }

    if (input.audioUrl) {
      const audioCache = await caches.open(OFFLINE_AUDIO_CACHE);
      const audioResponse = await fetch(input.audioUrl, { cache: "reload" });
      if (!audioResponse.ok) throw new Error("Could not fetch the narration");
      await audioCache.put(input.audioUrl, audioResponse);
      storedAudio = true;
    }

    const record: OfflineRecord = {
      version: OFFLINE_VERSION,
      slug: input.slug,
      title: input.title,
      url: input.url,
      ...(input.audioUrl ? { audioUrl: input.audioUrl } : {}),
      savedAt: Date.now(),
    };
    writeOfflineRecords([record, ...readOfflineRecords().filter((existing) => existing.slug !== input.slug)]);
    return record;
  } catch (error) {
    // Do not leave a half-saved page/audio behind when narration or storage fails.
    if (storedPage) await pages.delete(input.url).catch(() => undefined);
    if (storedAudio && input.audioUrl) {
      const audioCache = await caches.open(OFFLINE_AUDIO_CACHE);
      await audioCache.delete(input.audioUrl).catch(() => undefined);
    }
    throw error;
  }
}

export async function removeStoryOffline(slug: string): Promise<void> {
  const record = readOfflineRecords().find((item) => item.slug === slug);
  if (!record) return;
  if (typeof caches !== "undefined") {
    const pages = await caches.open(OFFLINE_PAGES_CACHE);
    await pages.delete(record.url);
    if (record.audioUrl) {
      const audio = await caches.open(OFFLINE_AUDIO_CACHE);
      await audio.delete(record.audioUrl);
    }
  }
  writeOfflineRecords(readOfflineRecords().filter((item) => item.slug !== slug));
}

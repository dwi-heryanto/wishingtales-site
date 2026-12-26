/**
 * The bedtime queue (ADR-0013-adjacent, local-only): the stories that will play
 * after the current narration ends. Stored in localStorage under `wt:audio:queue`
 * as validated `AudioQueueItem[]`; nothing leaves the device.
 */

export type AudioQueueItem = {
  slug: string;
  title: string;
  url: string;
  seconds: number;
  cover?: string;
};

export const AUDIO_QUEUE_KEY = "wt:audio:queue";
/** Fired on `window` whenever the queue changes, so the player and panel stay in step. */
export const AUDIO_QUEUE_EVENT = "wt:audio-queue-changed";

const MAX_QUEUE = 12;

/** Used when localStorage is blocked or over quota, so the queue still works in memory. */
let fallbackQueue: AudioQueueItem[] = [];
let storageUnavailable = false;

function isAudioQueueItem(value: unknown): value is AudioQueueItem {
  if (!value || typeof value !== "object") return false;
  if (!("slug" in value) || typeof value.slug !== "string" || value.slug.length === 0) return false;
  if (!("title" in value) || typeof value.title !== "string" || value.title.length === 0) return false;
  if (!("url" in value) || typeof value.url !== "string" || !value.url.startsWith("/") || value.url.startsWith("//")) {
    return false;
  }
  if (!("seconds" in value) || typeof value.seconds !== "number" || !Number.isFinite(value.seconds) || value.seconds <= 0) {
    return false;
  }
  if ("cover" in value && value.cover !== undefined && typeof value.cover !== "string") return false;
  return true;
}

function cleanItems(items: AudioQueueItem[]): AudioQueueItem[] {
  const seen = new Set<string>();
  const out: AudioQueueItem[] = [];
  for (const item of items) {
    if (!isAudioQueueItem(item) || seen.has(item.slug)) continue;
    seen.add(item.slug);
    out.push(item);
    if (out.length >= MAX_QUEUE) break;
  }
  return out;
}

export function readAudioQueue(): AudioQueueItem[] {
  if (storageUnavailable) return [...fallbackQueue];
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(AUDIO_QUEUE_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return cleanItems(raw.filter(isAudioQueueItem));
  } catch {
    storageUnavailable = true;
    return [...fallbackQueue];
  }
}

export function writeAudioQueue(items: AudioQueueItem[]): AudioQueueItem[] {
  const next = cleanItems(items);
  fallbackQueue = next;
  try {
    localStorage.setItem(AUDIO_QUEUE_KEY, JSON.stringify(next));
    storageUnavailable = false;
  } catch {
    storageUnavailable = true;
  }
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(AUDIO_QUEUE_EVENT));
  } catch {
    /* no window */
  }
  return next;
}

export function addToAudioQueue(item: AudioQueueItem): AudioQueueItem[] {
  const current = readAudioQueue();
  if (current.some((existing) => existing.slug === item.slug)) return current;
  return writeAudioQueue([...current, item]);
}

export function removeFromAudioQueue(slug: string): AudioQueueItem[] {
  return writeAudioQueue(readAudioQueue().filter((item) => item.slug !== slug));
}

export function clearAudioQueue(): AudioQueueItem[] {
  return writeAudioQueue([]);
}

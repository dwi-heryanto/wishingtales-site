/**
 * Local reading stats: active minutes per day, finished stories, gentle streaks and
 * badges. Everything lives in this browser under `wt:stats`; nothing is uploaded and
 * the page never assumes an account.
 */

export const STATS_KEY = "wt:stats";
export const STATS_EVENT = "wt:stats-changed";
export const MIN_DAY_SECONDS = 60;
const MAX_DAY_SECONDS = 24 * 60 * 60;

export type FinishedStory = {
  slug: string;
  title: string;
  url: string;
  genre: string;
  kind: "story" | "classic";
  minutes: number;
  at: number;
};

export type ReadingStats = {
  version: 1;
  /** Seconds read on story pages per local date, `YYYY-MM-DD`. */
  days: Record<string, number>;
  finished: Record<string, FinishedStory>;
};

export const EMPTY_STATS: ReadingStats = { version: 1, days: {}, finished: {} };

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function localDateKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function emptyStats(): ReadingStats {
  return { version: 1, days: {}, finished: {} };
}

function parseFinished(value: unknown): FinishedStory | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.slug !== "string" || item.slug.length === 0) return null;
  if (typeof item.title !== "string" || item.title.length === 0) return null;
  if (typeof item.url !== "string" || !item.url.startsWith("/")) return null;
  if (typeof item.genre !== "string") return null;
  if (item.kind !== "story" && item.kind !== "classic") return null;
  if (typeof item.minutes !== "number" || !Number.isFinite(item.minutes) || item.minutes < 0) return null;
  if (typeof item.at !== "number" || !Number.isFinite(item.at) || item.at < 0) return null;
  return {
    slug: item.slug,
    title: item.title,
    url: item.url,
    genre: item.genre,
    kind: item.kind,
    minutes: item.minutes,
    at: item.at,
  };
}

/** Accept only the stored shape; an unknown version or malformed day is dropped. */
export function parseStats(raw: unknown): ReadingStats {
  if (!raw || typeof raw !== "object") return emptyStats();
  const record = raw as Record<string, unknown>;
  if (record.version !== 1) return emptyStats();
  const days: Record<string, number> = {};
  if (record.days && typeof record.days === "object" && !Array.isArray(record.days)) {
    for (const [key, value] of Object.entries(record.days as Record<string, unknown>)) {
      if (!isValidDateKey(key)) continue;
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
      days[key] = Math.min(MAX_DAY_SECONDS, Math.floor(value));
    }
  }
  const finished: Record<string, FinishedStory> = {};
  if (record.finished && typeof record.finished === "object" && !Array.isArray(record.finished)) {
    for (const [slug, value] of Object.entries(record.finished as Record<string, unknown>)) {
      const item = parseFinished(value);
      if (item && item.slug === slug) finished[slug] = item;
    }
  }
  return { version: 1, days, finished };
}

export function readStats(): ReadingStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    return raw ? parseStats(JSON.parse(raw)) : emptyStats();
  } catch {
    return emptyStats();
  }
}

export function writeStats(stats: ReadingStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* private mode: the in-memory state still updates this view */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STATS_EVENT));
  }
}

export function addReadingSeconds(stats: ReadingStats, seconds: number, dateKey: string): ReadingStats {
  if (!isValidDateKey(dateKey) || !Number.isFinite(seconds) || seconds <= 0) return stats;
  const current = stats.days[dateKey] ?? 0;
  const next = Math.min(MAX_DAY_SECONDS, current + Math.floor(seconds));
  if (next === current) return stats;
  return { ...stats, days: { ...stats.days, [dateKey]: next } };
}

export function recordFinished(stats: ReadingStats, story: FinishedStory): ReadingStats {
  if (stats.finished[story.slug]) return stats;
  return { ...stats, finished: { ...stats.finished, [story.slug]: story } };
}

export function totalSeconds(days: Record<string, number>): number {
  return Object.values(days).reduce((sum, value) => sum + value, 0);
}

/** Rounded minutes for display; under half a minute reads as 0. */
export function toMinutes(seconds: number): number {
  return Math.round(Math.max(0, seconds) / 60);
}

export function formatDuration(seconds: number): string {
  const minutes = toMinutes(seconds);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * Days in a row with at least one minute read. A day that has not been read yet does
 * not break the streak until it is over: if today is still empty, count from yesterday.
 */
export function currentStreak(days: Record<string, number>, todayKey: string): number {
  if (!isValidDateKey(todayKey)) return 0;
  const qualifies = (key: string) => (days[key] ?? 0) >= MIN_DAY_SECONDS;
  let cursor = qualifies(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
  let streak = 0;
  while (streak < 3660 && qualifies(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export type WeekDay = {
  date: string;
  seconds: number;
  minutes: number;
  weekday: string;
  dayLabel: string;
  isToday: boolean;
};

export function weeklyMinutes(days: Record<string, number>, todayKey: string): WeekDay[] {
  if (!isValidDateKey(todayKey)) return [];
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDateKey(todayKey, index - 6);
    const seconds = Math.max(0, days[date] ?? 0);
    const utc = new Date(`${date}T00:00:00Z`);
    return {
      date,
      seconds,
      minutes: toMinutes(seconds),
      weekday: WEEKDAY.format(utc),
      dayLabel: DAY_MONTH.format(utc),
      isToday: date === todayKey,
    };
  });
}

export type StatBadge = {
  id: string;
  title: string;
  description: string;
  earned: boolean;
  /** Shown when the badge is not earned yet: "1 of 3 stories". */
  progress: string;
};

export function badgesFor(stats: ReadingStats, todayKey: string): StatBadge[] {
  const total = totalSeconds(stats.days);
  const finished = Object.values(stats.finished);
  const finishedCount = finished.length;
  const streak = currentStreak(stats.days, todayKey);
  const genres = new Set(finished.map((story) => story.genre)).size;
  const hasClassic = finished.some((story) => story.kind === "classic");
  const badge = (
    id: string,
    title: string,
    description: string,
    earned: boolean,
    progress: string,
  ): StatBadge => ({ id, title, description, earned, progress });

  return [
    badge("first-minute", "First minute", "Read for a whole minute.", total >= 60, "0 of 1 min"),
    badge("first-story", "First story finished", "Reach the end of a story.", finishedCount >= 1, "0 of 1 story"),
    badge("three-stories", "Three stories", "Finish three stories.", finishedCount >= 3, `${Math.min(finishedCount, 3)} of 3 stories`),
    badge("ten-stories", "Ten stories", "Finish ten stories.", finishedCount >= 10, `${Math.min(finishedCount, 10)} of 10 stories`),
    badge("half-hour", "Half an hour", "Read for thirty minutes.", total >= 30 * 60, `${Math.min(toMinutes(total), 30)} of 30 min`),
    badge("two-hours", "Two hours", "Read for two hours.", total >= 120 * 60, `${Math.min(toMinutes(total), 120)} of 120 min`),
    badge("three-day-streak", "Three-day streak", "Read on three days in a row.", streak >= 3, `${Math.min(streak, 3)} of 3 days`),
    badge("seven-day-streak", "Seven-day streak", "Read on seven days in a row.", streak >= 7, `${Math.min(streak, 7)} of 7 days`),
    badge("genre-explorer", "Genre explorer", "Finish stories from three genres.", genres >= 3, `${Math.min(genres, 3)} of 3 genres`),
    badge("classic-reader", "Classic reader", "Finish a retold classic.", hasClassic, "0 of 1 classic"),
  ];
}

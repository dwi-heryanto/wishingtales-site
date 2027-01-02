import type { Entry } from "./content.ts";
import { isAdult } from "./tiers.ts";

/** The UTC date a build serves, `YYYY-MM-DD`. */
export function dateKeyUtc(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real `YYYY-MM-DD` calendar date. */
export function isNightDateKey(value: string): boolean {
  if (!DATE_KEY.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Move a date key by whole UTC days. */
export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Thirty recent date keys, newest first. Starting one day ahead of UTC today keeps a
 * reader's local "tonight" reachable in eastern timezones (UTC+1 through UTC+14) and
 * ending 28 days back keeps western offsets (UTC-1 through UTC-12) covered.
 */
export const NIGHT_ARCHIVE_DAYS = 30;

export function nightArchiveDates(today = dateKeyUtc(), days = NIGHT_ARCHIVE_DAYS): string[] {
  const newest = shiftDateKey(today, 1);
  return Array.from({ length: days }, (_, index) => shiftDateKey(newest, -index));
}

export type NightCalendar = {
  slug: string;
  title: string;
  /** One line above the title, in the page's existing eyebrow voice. */
  eyebrow: string;
  summary: string;
  /** The intro paragraph under the h1. */
  body: string;
  /** Deterministic dates for the build year, oldest first. */
  dates: string[];
};

function yearDates(year: number, month: number, fromDay: number, toDay: number): string[] {
  const pad = (value: number) => String(value).padStart(2, "0");
  return Array.from({ length: toDay - fromDay + 1 }, (_, index) => `${year}-${pad(month)}-${pad(fromDay + index)}`);
}

/** Seasonal calendars: fixed date ranges for the build year, no database or cron. */
export function nightCalendars(year: number): NightCalendar[] {
  const summer: string[] = [];
  let summerDate = `${year}-06-01`;
  while (summerDate <= `${year}-08-31`) {
    summer.push(summerDate);
    summerDate = shiftDateKey(summerDate, 7);
  }
  return [
    {
      slug: "december-nights",
      title: "December nights",
      eyebrow: "Seasonal calendar",
      summary: "One story for every night from 1 to 24 December.",
      body: "A story for each night of December as the year winds down: twenty-four picks from the children's library, one for every evening from the first of the month to Christmas Eve. The dates are fixed to the year, and each night uses the same deterministic pick as the home page.",
      dates: yearDates(year, 12, 1, 24),
    },
    {
      slug: "summer-nights",
      title: "Summer nights",
      eyebrow: "Seasonal calendar",
      summary: "A story for each week of June, July and August.",
      body: "Long evenings, lighter routines and a story to close the day: one pick for each week of the summer, from the first week of June through the last week of August. The dates are fixed to the year, and each week uses the same deterministic pick as the home page.",
      dates: summer,
    },
  ];
}

/** The visitor's local calendar date, `YYYY-MM-DD`; the client island uses this for tonight. */
export function dateKeyLocal(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The compact story shape a night pick renders, shared by the server and client. */
export type NightStory = {
  slug: string;
  title: string;
  url: string;
  summary: string;
  cover: string;
  coverAlt: string;
  readingTime: number;
  byline: string;
};

export function isNightStory(value: unknown): value is NightStory {
  if (!value || typeof value !== "object") return false;
  if (!("slug" in value) || typeof value.slug !== "string") return false;
  if (!("title" in value) || typeof value.title !== "string") return false;
  if (!("url" in value) || typeof value.url !== "string") return false;
  if (!("summary" in value) || typeof value.summary !== "string") return false;
  if (!("cover" in value) || typeof value.cover !== "string") return false;
  if (!("coverAlt" in value) || typeof value.coverAlt !== "string") return false;
  if (!("readingTime" in value) || typeof value.readingTime !== "number") return false;
  if (!("byline" in value) || typeof value.byline !== "string") return false;
  return true;
}

/** FNV-1a, 32-bit: stable across builds and runtimes, so a date always picks the same story. */
function hashDate(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic daily pick from the supplied (already children-only) stories. Sorting
 * by slug keeps the result independent of the caller's input order, and the client
 * island runs the same algorithm on its local date.
 */
export function pickNight<T extends { slug: string }>(items: T[], dateKey = dateKeyLocal()): T | undefined {
  const sorted = [...items].sort((left, right) => left.slug.localeCompare(right.slug));
  if (sorted.length === 0) return undefined;
  return sorted[hashDate("wishingtales-night:" + dateKey) % sorted.length];
}

/**
 * The Story of the Night: a deterministic daily pick from the children's library.
 * Gated stories are excluded here as well as in the catalogue, so the pick can never
 * leak behind the adult notice.
 */
export function storyOfTheNight(entries: Entry[], dateKey = dateKeyUtc()): Entry | undefined {
  return pickNight(
    entries.filter((entry) => !isAdult(entry.ageTier)),
    dateKey,
  );
}

export function toNightStory(entry: Entry): NightStory {
  return {
    slug: entry.slug,
    title: entry.title,
    url: entry.url,
    summary: entry.summary,
    cover: entry.cover,
    coverAlt: entry.coverAlt,
    readingTime: entry.readingTime,
    byline: entry.byline,
  };
}

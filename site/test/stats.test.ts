import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_STATS,
  addReadingSeconds,
  badgesFor,
  currentStreak,
  formatDuration,
  parseStats,
  recordFinished,
  shiftDateKey,
  totalSeconds,
  weeklyMinutes,
} from "../lib/stats.ts";

test("stats parse only valid stored shapes", () => {
  assert.deepEqual(parseStats(null), EMPTY_STATS);
  assert.deepEqual(parseStats({ version: 2, days: { "2026-12-21": 30 } }), EMPTY_STATS);
  const parsed = parseStats({
    version: 1,
    days: { "2026-12-21": 90, "bad": 20, "2026-12-20": -4, "2026-12-19": 999999 },
    finished: {
      a: { slug: "a", title: "A", url: "/8-12/quest/a/", genre: "Quest", kind: "story", minutes: 9, at: 5 },
      b: { slug: "different", title: "B", url: "/b/", genre: "Funny", kind: "story", minutes: 1, at: 1 },
      c: { slug: "c", title: "C", url: "http://bad", genre: "Funny", kind: "story", minutes: 1, at: 1 },
    },
  });
  assert.deepEqual(parsed.days, { "2026-12-21": 90, "2026-12-19": 86400 });
  assert.deepEqual(Object.keys(parsed.finished), ["a"]);
  assert.equal(parsed.finished.a.title, "A");
});

test("reading seconds accumulate per day and cap at a day", () => {
  const one = addReadingSeconds(EMPTY_STATS, 30, "2026-12-21");
  assert.equal(one.days["2026-12-21"], 30);
  const two = addReadingSeconds(one, 45, "2026-12-21");
  assert.equal(two.days["2026-12-21"], 75);
  assert.equal(one.days["2026-12-21"], 30, "the previous object is not mutated");
  assert.equal(addReadingSeconds(two, 0, "2026-12-21"), two);
  assert.equal(addReadingSeconds(two, 5, "nope"), two);
  const capped = addReadingSeconds({ version: 1, days: { "2026-12-21": 86390 }, finished: {} }, 100, "2026-12-21");
  assert.equal(capped.days["2026-12-21"], 86400);
  assert.equal(totalSeconds({ "2026-12-21": 60, "2026-12-20": 30 }), 90);
});

test("finished stories are recorded once and keep their metadata", () => {
  const story = {
    slug: "one",
    title: "One",
    url: "/8-12/quest/one/",
    genre: "Quest",
    kind: "story" as const,
    minutes: 9,
    at: 100,
  };
  const once = recordFinished(EMPTY_STATS, story);
  assert.deepEqual(once.finished.one, story);
  assert.equal(recordFinished(once, { ...story, title: "Changed", at: 200 }), once);
});

test("streaks are gentle: today may be empty without breaking yesterday's run", () => {
  const days = {
    "2026-12-21": 120,
    "2026-12-20": 61,
    "2026-12-19": 60,
    "2026-12-18": 59,
    "2026-12-17": 600,
  };
  assert.equal(currentStreak(days, "2026-12-21"), 3);
  assert.equal(currentStreak({ ...days, "2026-12-21": 0 }, "2026-12-21"), 2);
  assert.equal(currentStreak({ "2026-12-20": 600 }, "2026-12-21"), 1);
  assert.equal(currentStreak({ "2026-12-19": 600 }, "2026-12-21"), 0);
  assert.equal(currentStreak({}, "2026-12-21"), 0);
  assert.equal(currentStreak(days, "bad"), 0);
  assert.equal(shiftDateKey("2026-03-01", -1), "2026-02-28");
});

test("the weekly chart is seven days oldest to newest with today flagged", () => {
  const week = weeklyMinutes({ "2026-12-21": 120, "2026-12-20": 59, "2026-12-14": 600 }, "2026-12-21");
  assert.equal(week.length, 7);
  assert.deepEqual(week.map((day) => day.date), [
    "2026-12-15",
    "2026-12-16",
    "2026-12-17",
    "2026-12-18",
    "2026-12-19",
    "2026-12-20",
    "2026-12-21",
  ]);
  assert.deepEqual(week.at(-1), {
    date: "2026-12-21",
    seconds: 120,
    minutes: 2,
    weekday: "Mon",
    dayLabel: "21 Dec",
    isToday: true,
  });
  assert.equal(week[5].minutes, 1);
  assert.equal(week[0].minutes, 0);
});

test("badges reflect reading time, finished stories, streaks and variety", () => {
  const empty = badgesFor(EMPTY_STATS, "2026-12-21");
  assert.equal(empty.length, 10);
  assert.equal(empty.filter((badge) => badge.earned).length, 0);

  const stats = {
    version: 1 as const,
    days: { "2026-12-21": 1800, "2026-12-20": 1800, "2026-12-19": 1800 },
    finished: {
      a: { slug: "a", title: "A", url: "/a/", genre: "Funny", kind: "story" as const, minutes: 9, at: 1 },
      b: { slug: "b", title: "B", url: "/b/", genre: "Quest", kind: "story" as const, minutes: 9, at: 2 },
      c: { slug: "c", title: "C", url: "/c/", genre: "Folk tale", kind: "classic" as const, minutes: 10, at: 3 },
    },
  };
  const badges = Object.fromEntries(badgesFor(stats, "2026-12-21").map((badge) => [badge.id, badge]));
  assert.equal(badges["first-minute"].earned, true);
  assert.equal(badges["first-story"].earned, true);
  assert.equal(badges["three-stories"].earned, true);
  assert.equal(badges["ten-stories"].earned, false);
  assert.equal(badges["ten-stories"].progress, "3 of 10 stories");
  assert.equal(badges["half-hour"].earned, true);
  assert.equal(badges["two-hours"].earned, false);
  assert.equal(badges["three-day-streak"].earned, true);
  assert.equal(badges["seven-day-streak"].earned, false);
  assert.equal(badges["genre-explorer"].earned, true);
  assert.equal(badges["classic-reader"].earned, true);
});

test("durations read naturally in minutes and hours", () => {
  assert.equal(formatDuration(0), "0 min");
  assert.equal(formatDuration(59), "1 min");
  assert.equal(formatDuration(3600), "1 h");
  assert.equal(formatDuration(5400), "1 h 30 min");
});

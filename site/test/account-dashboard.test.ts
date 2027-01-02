import assert from "node:assert/strict";
import test from "node:test";
import {
  contextLabel,
  mergeContinueReading,
  mergedFavoriteCount,
  summarizePaths,
  type AccountEntry,
} from "../lib/account-dashboard.ts";

const entries: AccountEntry[] = [
  { slug: "a", title: "A", url: "/a/", cover: "/a.jpg", coverAlt: "A", readingTime: 10 },
  { slug: "b", title: "B", url: "/b/", cover: "/b.jpg", coverAlt: "B", readingTime: 20 },
  { slug: "c", title: "C", url: "/c/", cover: "/c.jpg", coverAlt: "C", readingTime: 30 },
];

test("account context labels are useful, with a safe fallback", () => {
  assert.equal(contextLabel("family"), "Reading with kids");
  assert.equal(contextLabel("solo"), "Reading for myself");
  assert.equal(contextLabel("both"), "Family and solo reading");
  assert.equal(contextLabel(undefined), "Reader account");
  assert.equal(contextLabel("admin"), "Reader account");
});

test("continue reading merges local and server progress and skips unknown slugs", () => {
  const items = mergeContinueReading(
    {
      a: { pct: 40, at: 100, title: "A local", url: "/a/" },
      unknown: { pct: 20, at: 200, title: "Local only", url: "/local/" },
      c: { pct: 96, at: 300, title: "C", url: "/c/" },
    },
    {
      a: { position: 0.6, completed: false },
      b: { position: 0.5, completed: false },
      c: { position: 1, completed: true },
    },
    entries,
    3,
  );

  assert.deepEqual(
    items.map((item) => [item.slug, item.pct]),
    [
      ["a", 60],
      ["b", 50],
    ],
  );
  assert.equal(items[0].minutesLeft, 4);
  assert.equal(items[1].minutesLeft, 10);
});

test("continue reading leaves out finished and barely started stories", () => {
  const items = mergeContinueReading(
    {
      a: { pct: 1, at: 1, title: "A", url: "/a/" },
      b: { pct: 95, at: 2, title: "B", url: "/b/" },
    },
    { c: { position: 1, completed: true } },
    entries,
  );
  assert.deepEqual(items, []);
});

test("path summaries show started paths, active first, with the next story", () => {
  const paths = [
    { slug: "p1", title: "Path one", entries: ["a", "b", "c"] },
    { slug: "p2", title: "Path two", entries: ["a", "b"] },
    { slug: "p3", title: "Path three", entries: ["a"] },
  ];
  const progress: Record<string, string[]> = {
    p1: ["a", "c", "not-a-story"],
    p2: [],
    p3: ["a"],
  };

  const summaries = summarizePaths(paths, (slug) => progress[slug] ?? [], entries, 2);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].slug, "p1");
  assert.equal(summaries[0].done, 2);
  assert.equal(summaries[0].percent, 67);
  assert.equal(summaries[0].nextSlug, "b");
  assert.equal(summaries[0].nextTitle, "B");
  assert.equal(summaries[0].complete, false);
  assert.equal(summaries[1].slug, "p3");
  assert.equal(summaries[1].complete, true);
});

test("path totals use only the entries this build resolved", () => {
  const summaries = summarizePaths(
    [{ slug: "partial", title: "Partial path", entries: ["a", "missing"] }],
    () => ["a"],
    entries,
  );
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].total, 1);
  assert.equal(summaries[0].done, 1);
  assert.equal(summaries[0].percent, 100);
  assert.equal(summaries[0].complete, true);
  assert.equal(summaries[0].nextSlug, null);
});

test("favourite counts are a set union of device and account hearts", () => {
  assert.equal(mergedFavoriteCount(["a", "b"], ["b", "c"]), 3);
  assert.equal(mergedFavoriteCount([], []), 0);
});

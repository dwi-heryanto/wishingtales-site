import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { READING_PATHS, entriesForPath, pathBySlug, pathProgress } from "../lib/paths.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");

function readIndex(dir: string): { stories: Record<string, Record<string, unknown>>; classics: Record<string, Record<string, unknown>> } {
  return JSON.parse(fs.readFileSync(path.join(ROOT, dir, "index.json"), "utf8"));
}

test("reading paths are unique, complete definitions", () => {
  const slugs = new Set<string>();
  for (const item of READING_PATHS) {
    assert.match(item.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!slugs.has(item.slug), "duplicate path slug " + item.slug);
    slugs.add(item.slug);
    assert.ok(item.title.trim().length > 0);
    assert.ok(item.summary.trim().length > 0);
    assert.ok(item.body.trim().length > 0);
    assert.equal(new Set(item.entries).size, item.entries.length, item.slug + " repeats a story");
  }
  assert.equal(pathBySlug("classics-in-an-evening")?.title, "Classics in an evening");
  assert.equal(pathBySlug("missing"), undefined);
});

test("every production path resolves to published children's stories in order", () => {
  const index = readIndex("content");
  const known = new Map<string, Record<string, unknown>>(Object.entries({ ...index.stories, ...index.classics }));
  for (const item of READING_PATHS) {
    assert.ok(item.entries.length >= 4, item.slug + " should hold at least four stories");
    for (const slug of item.entries) {
      const entry = known.get(slug);
      assert.ok(entry, item.slug + " references missing story " + slug);
      assert.notEqual(entry.ageTier, "13+", item.slug + " links an adult story " + slug);
      assert.notEqual(entry.ageTier, "18+", item.slug + " links an adult story " + slug);
    }
  }
});

test("fixture content still resolves the classics path for the build check", () => {
  const index = readIndex("site/test/fixtures/content");
  const fixtureEntries = Object.entries({ ...index.stories, ...index.classics }).map(([slug, entry]) => ({
    slug,
    ageTier: String(entry.ageTier),
  }));
  const resolved = READING_PATHS.map((item) => entriesForPath(item, fixtureEntries as never)).filter(
    (entries) => entries.length > 0,
  );
  assert.ok(resolved.length > 0);
  const classics = entriesForPath(pathBySlug("classics-in-an-evening")!, fixtureEntries as never);
  assert.deepEqual(
    classics.map((entry) => entry.slug),
    ["the-fisherman-and-his-wife"],
  );
});

test("path progress counts only known slugs and names the next story", () => {
  const ordered = ["one", "two", "three"];
  assert.deepEqual(pathProgress(ordered, []), {
    done: 0,
    total: 3,
    percent: 0,
    nextSlug: "one",
    complete: false,
  });
  assert.deepEqual(pathProgress(ordered, ["two", "stale", "two"]), {
    done: 1,
    total: 3,
    percent: 33,
    nextSlug: "one",
    complete: false,
  });
  assert.deepEqual(pathProgress(ordered, ["one", "two", "three"]), {
    done: 3,
    total: 3,
    percent: 100,
    nextSlug: null,
    complete: true,
  });
  assert.deepEqual(pathProgress([], []), {
    done: 0,
    total: 0,
    percent: 0,
    nextSlug: null,
    complete: false,
  });
});

test("entriesForPath keeps definition order and skips unknown slugs", () => {
  const path = { slug: "p", title: "P", eyebrow: "", summary: "", body: "", entries: ["b", "missing", "a"] };
  const entries = [{ slug: "a" }, { slug: "b" }, { slug: "c" }] as never;
  assert.deepEqual(
    entriesForPath(path, entries).map((entry: { slug: string }) => entry.slug),
    ["b", "a"],
  );
});

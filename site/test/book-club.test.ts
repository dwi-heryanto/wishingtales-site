import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { BOOK_CLUB_PICKS, bookClubPickForDate, resolveBookClubPicks } from "../lib/book-club.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");

function readIndex(dir: string): { stories: Record<string, Record<string, unknown>>; classics: Record<string, Record<string, unknown>> } {
  return JSON.parse(fs.readFileSync(path.join(ROOT, dir, "index.json"), "utf8"));
}

test("book club picks are complete, unique and ask at least five questions", () => {
  const slugs = new Set<string>();
  for (const pick of BOOK_CLUB_PICKS) {
    assert.ok(!slugs.has(pick.slug), "duplicate pick " + pick.slug);
    slugs.add(pick.slug);
    assert.ok(pick.blurb.trim().length > 20, pick.slug + " blurbs");
    assert.ok(pick.activity.trim().length > 20, pick.slug + " activity");
    assert.ok(pick.questions.length >= 5, pick.slug + " questions");
    assert.equal(new Set(pick.questions).size, pick.questions.length, pick.slug + " repeats a question");
    assert.ok(pick.questions.every((question) => question.trim().endsWith("?")), pick.slug + " question punctuation");
  }
});

test("every production pick points at a published children's story", () => {
  const index = readIndex("content");
  const known = new Map(Object.entries({ ...index.stories, ...index.classics }));
  for (const pick of BOOK_CLUB_PICKS) {
    const entry = known.get(pick.slug);
    assert.ok(entry, "missing story " + pick.slug);
    assert.notEqual(entry.ageTier, "13+");
    assert.notEqual(entry.ageTier, "18+");
  }
});

test("the fixture build still resolves the classic pick", () => {
  const index = readIndex("site/test/fixtures/content");
  const entries = Object.entries({ ...index.stories, ...index.classics }).map(([slug, entry]) => ({
    slug,
    title: String(entry.title),
  }));
  const resolved = resolveBookClubPicks(entries as never);
  assert.deepEqual(
    resolved.map((item) => item.entry.slug),
    ["the-fisherman-and-his-wife"],
  );
});

test("the weekly pick is deterministic and rotates through the list", () => {
  const picks = ["a", "b", "c"].map((slug, index) => ({
    pick: BOOK_CLUB_PICKS[0],
    entry: { slug, title: slug, index },
  })) as never;
  assert.equal(bookClubPickForDate(picks, "2026-12-21"), bookClubPickForDate(picks, "2026-12-27"));
  const first = bookClubPickForDate(picks, "2026-12-21");
  const nextWeek = bookClubPickForDate(picks, "2026-12-28");
  assert.ok(first && nextWeek);
  assert.notEqual(first.entry.slug, nextWeek.entry.slug);
  assert.equal(bookClubPickForDate([], "2026-12-21"), undefined);
});

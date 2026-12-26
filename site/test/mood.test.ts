import assert from "node:assert/strict";
import test from "node:test";
import { getKidsEntries } from "../lib/content.ts";
import { MOOD_IDS, PACE_IDS, deriveMoods, derivePace, moodLabel, paceLabel } from "../lib/mood.ts";

test("moods are derived from the closed genre and theme vocabulary", () => {
  assert.deepEqual(deriveMoods({ genres: ["funny", "adventure"], themes: ["courage"] }), [
    "funny",
    "adventurous",
    "hopeful",
  ]);
  assert.deepEqual(deriveMoods({ genres: ["spooky"], themes: ["home"] }), ["cozy", "spooky"]);
  assert.deepEqual(deriveMoods({ genres: ["fantasy"], themes: ["wonder"] }), ["magical", "hopeful"]);
  assert.deepEqual(deriveMoods({ genres: [], themes: [] }), ["hopeful"]);
  assert.ok(deriveMoods({ genres: ["slice of life"], themes: [] }).includes("cozy"));
  for (const id of ["cozy", "funny", "spooky", "adventurous", "mysterious", "magical", "hopeful", "gentle"]) {
    assert.ok((MOOD_IDS as readonly string[]).includes(id));
    assert.ok(moodLabel(id as (typeof MOOD_IDS)[number]).length > 0);
  }
});

test("pace thresholds follow average words per sentence", () => {
  const gentle = "One two three. Four five six. Seven eight nine.";
  const steady = "One two three four five six seven eight. One two three four five six seven eight.";
  const brisk =
    "One two three four five six seven eight nine ten eleven twelve. One two three four five six seven eight nine ten eleven twelve.";
  assert.equal(derivePace(gentle), "gentle");
  assert.equal(derivePace(steady), "steady");
  assert.equal(derivePace(brisk), "brisk");
  assert.equal(derivePace(""), "steady");
  assert.ok((PACE_IDS as readonly string[]).includes("gentle"));
  assert.equal(paceLabel("brisk"), "Brisk pace");
});

test("every children's story gets at least one mood and a valid pace", () => {
  const entries = getKidsEntries();
  assert.ok(entries.length > 0);
  const moodsSeen = new Set<string>();
  const pacesSeen = new Set<string>();
  for (const entry of entries) {
    assert.ok(entry.moods.length >= 1, entry.slug + " has no mood");
    assert.ok(entry.moods.every((mood) => (MOOD_IDS as readonly string[]).includes(mood)));
    assert.ok((PACE_IDS as readonly string[]).includes(entry.pace));
    entry.moods.forEach((mood) => moodsSeen.add(mood));
    pacesSeen.add(entry.pace);
  }
  assert.ok(moodsSeen.size >= 4, "mood vocabulary is too narrow: " + [...moodsSeen].join(", "));
  assert.ok(pacesSeen.size >= 2, "pace split is collapsed: " + [...pacesSeen].join(", "));
});

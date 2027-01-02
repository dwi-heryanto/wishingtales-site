import assert from "node:assert/strict";
import test from "node:test";
import { activityPrompts, buildWordSearch, selectStoryWords } from "../lib/activity.ts";

test("story words skip stopwords, short words and long words", () => {
  const words = selectStoryWords(
    "The lantern was bright, and the lighthouse keeper climbed carefully. Bright lantern, bright light.",
    "The Lantern",
    6,
  );
  assert.ok(words.includes("LANTERN"));
  assert.ok(words.includes("LIGHTHOUSE"));
  assert.ok(words.includes("BRIGHT"));
  assert.ok(!words.includes("THE"));
  assert.ok(words.every((word) => /^[A-Z]{4,10}$/.test(word)));
  assert.equal(new Set(words).size, words.length);
});

test("word searches are deterministic and every placed word is in the grid", () => {
  const words = ["LANTERN", "HARBOUR", "STORM", "WICK", "TOWER", "NIGHT"];
  const first = buildWordSearch(words, 12, "the-first-lantern");
  const second = buildWordSearch(words, 12, "the-first-lantern");
  assert.deepEqual(first, second);
  assert.equal(first.grid.length, 12);
  assert.ok(first.grid.every((row) => row.length === 12 && row.every((cell) => /^[A-Z]$/.test(cell))));
  assert.ok(first.words.length >= 4);
  assert.deepEqual(first.unplaced, words.filter((word) => !first.words.includes(word)));
  for (const placement of first.placements) {
    const dr = placement.direction === "across" ? 0 : placement.direction === "down" ? 1 : placement.direction === "diagonally down-right" ? 1 : -1;
    const dc = placement.direction === "across" ? 1 : placement.direction === "down" ? 0 : 1;
    for (let index = 0; index < placement.word.length; index += 1) {
      const row = placement.row - 1 + dr * index;
      const col = placement.col - 1 + dc * index;
      assert.equal(first.grid[row][col], placement.word[index], placement.word + " at " + index);
    }
  }
});

test("a real story produces a usable activity pack", () => {
  const body =
    "The lamp went out at the worst possible hour. Nell counted the waves while she waited for her father to come back up the tower stairs. The wind pushed at the glass like something with shoulders. She went, one hand on the cold rail, the other holding the spare wick against her chest.";
  const words = selectStoryWords(body, "The First Lantern", 6);
  const search = buildWordSearch(words, 12, "the-first-lantern");
  assert.ok(search.words.length >= 4, "placed " + search.words.length + " of " + words.length);
  assert.ok(search.placements.every((placement) => placement.row >= 1 && placement.col >= 1));
  assert.equal(activityPrompts("The First Lantern").length, 4);
  assert.ok(activityPrompts("The First Lantern")[0].includes("The First Lantern"));
});

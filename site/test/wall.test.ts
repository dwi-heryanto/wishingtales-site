import assert from "node:assert/strict";
import test from "node:test";
import type { Entry } from "../lib/content.ts";
import { EMPTY_WALL, matchesWall, readWallState, writeWallState } from "../lib/wall.ts";

const ENTRY = {
  readingTime: 9,
  genres: ["quest"],
  themes: ["courage"],
  intensity: undefined,
  readingLevel: "steady",
  moods: ["adventurous", "hopeful"],
  pace: "gentle",
} as unknown as Entry;

test("mood and pace filters round-trip through the URL", () => {
  assert.deepEqual(EMPTY_WALL, {
    q: "",
    time: "",
    genre: "",
    theme: "",
    intensity: "",
    level: "",
    mood: "",
    pace: "",
    sort: "newest",
  });
  const state = readWallState("?q=compass&mood=adventurous&pace=gentle&level=steady&sort=title");
  assert.equal(state.mood, "adventurous");
  assert.equal(state.pace, "gentle");
  assert.equal(state.level, "steady");
  assert.equal(state.sort, "title");
  assert.equal(writeWallState(state), "q=compass&level=steady&mood=adventurous&pace=gentle&sort=title");
  const invalid = readWallState("?mood=nonsense&pace=teleport");
  assert.equal(invalid.mood, "");
  assert.equal(invalid.pace, "");
  assert.equal(writeWallState(EMPTY_WALL), "");
});

test("wall matching applies mood and pace alongside the existing facets", () => {
  assert.equal(matchesWall(ENTRY, EMPTY_WALL, ""), true);
  assert.equal(matchesWall(ENTRY, readWallState("?mood=adventurous"), ""), true);
  assert.equal(matchesWall(ENTRY, readWallState("?mood=spooky"), ""), false);
  assert.equal(matchesWall(ENTRY, readWallState("?pace=gentle"), ""), true);
  assert.equal(matchesWall(ENTRY, readWallState("?pace=brisk"), ""), false);
  assert.equal(matchesWall(ENTRY, readWallState("?level=steady&mood=hopeful&pace=gentle"), ""), true);
});

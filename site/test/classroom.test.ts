import assert from "node:assert/strict";
import test from "node:test";
import { getKidsThemes } from "../lib/content.ts";
import {
  CLASSROOM_MAX_STORIES,
  buildClassroomPack,
  classroomQuestions,
  readClassroomPackId,
  writeClassroomPackId,
} from "../lib/classroom.ts";

test("a classroom pack caps stories, builds a word search and five questions", () => {
  const hub = getKidsThemes().find((candidate) => candidate.entries.length > 0);
  assert.ok(hub, "a children's theme with stories");
  const pack = buildClassroomPack({
    id: "theme-" + hub.slug,
    kind: "Theme",
    name: hub.title,
    intro: hub.summary,
    entries: hub.entries,
  });
  assert.ok(pack);
  assert.equal(pack.id, "theme-" + hub.slug);
  assert.equal(pack.kind, "Theme");
  assert.ok(pack.stories.length >= 1 && pack.stories.length <= CLASSROOM_MAX_STORIES);
  assert.equal(pack.stories[0].slug, hub.entries[0].slug);
  assert.equal(pack.search.size, 12);
  assert.equal(pack.search.grid.length, 12);
  assert.ok(pack.words.length >= 1);
  assert.equal(pack.questions.length, 5);
  assert.ok(pack.questions.every((question) => question.trim().endsWith("?")));
  assert.ok(pack.groupActivity.includes(hub.entries[0].title));
  assert.equal(buildClassroomPack({ id: "empty", kind: "Genre", name: "Empty", intro: "", entries: [] }), null);
});

test("classroom questions include the first story title and the shelf name", () => {
  const questions = classroomQuestions("Night", "The First Night");
  assert.equal(questions.length, 5);
  assert.ok(questions[0].includes("The First Night"));
  assert.ok(questions[0].includes("night"));
  assert.equal(new Set(questions).size, 5);
});

test("classroom pack URL state round-trips", () => {
  assert.equal(readClassroomPackId("?pack=theme-night"), "theme-night");
  assert.equal(readClassroomPackId(""), "");
  assert.equal(writeClassroomPackId("genre-spooky"), "pack=genre-spooky");
});

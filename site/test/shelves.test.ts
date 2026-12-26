import assert from "node:assert/strict";
import test from "node:test";
import { MAX_SHELF_SLUGS, SHELVES, emptyShelves, isShelfId, parseShelves, toggleShelfSlug } from "../lib/shelves.ts";

test("shelves parse only known ids, dedupe slugs and cap each shelf", () => {
  assert.deepEqual(parseShelves(null), emptyShelves());
  assert.deepEqual(Object.keys(emptyShelves()), SHELVES.map((shelf) => shelf.id));
  const parsed = parseShelves({
    want: ["a", "a", 4, "b"],
    again: ["c"],
    class: "not-an-array",
    ignore: ["x"],
  });
  assert.deepEqual(parsed, { want: ["a", "b"], again: ["c"], class: [] });
  const many = Array.from({ length: MAX_SHELF_SLUGS + 10 }, (_, index) => "slug-" + index);
  const capped = parseShelves({ want: many });
  assert.equal(capped.want.length, MAX_SHELF_SLUGS);
  assert.equal(capped.want[0], "slug-10");
});

test("toggle adds and removes a slug without mutating the previous state", () => {
  const start = emptyShelves();
  const added = toggleShelfSlug(start, "want", "story-a");
  assert.deepEqual(start.want, []);
  assert.deepEqual(added.want, ["story-a"]);
  const again = toggleShelfSlug(added, "want", "story-a");
  assert.deepEqual(again.want, []);
  assert.deepEqual(added.want, ["story-a"]);
  assert.ok(isShelfId("want"));
  assert.equal(isShelfId("favorites"), false);
});

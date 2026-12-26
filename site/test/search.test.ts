import assert from "node:assert/strict";
import test from "node:test";
import { makeSnippet, plainProse, searchProseIndex, searchTokens, type SearchIndex } from "../lib/search.ts";

const INDEX: SearchIndex = {
  version: 1,
  stories: [
    {
      slug: "the-first-lantern",
      title: "The First Lantern",
      url: "/8-12/adventure/the-first-lantern/",
      summary: "A harbour light goes out.",
      text: "Nell counted the waves while she waited. The wind pushed at the glass like something with shoulders.",
    },
    {
      slug: "moon-boat",
      title: "The Moon Boat",
      url: "/8-12/quest/moon-boat/",
      summary: "A boat sails at night.",
      text: "The harbour was quiet and the moon was bright. A lantern swung on the bow.",
    },
  ],
};

test("plain prose strips the story markdown subset", () => {
  assert.equal(
    plainProse("## A heading\n\nHe said **hello** to *her* & [ran](/browse/).\n\n> A quote\n\n- one\n- two"),
    "A heading He said hello to her & ran. A quote one two",
  );
});

test("search tokens normalise case and accents", () => {
  assert.deepEqual(searchTokens("Café,  LANTERN! 1889"), ["cafe", "lantern", "1889"]);
  assert.deepEqual(searchTokens("   "), []);
});

test("full-text search requires every token and ranks title hits first", () => {
  const hits = searchProseIndex(INDEX, "lantern");
  assert.equal(hits.length, 2);
  assert.equal(hits[0].slug, "the-first-lantern");
  assert.equal(hits[1].slug, "moon-boat");
  assert.ok(hits[0].snippet.startsWith("Nell counted"));
  assert.ok(hits[1].snippet.includes("lantern"));
  assert.equal(searchProseIndex(INDEX, "lantern shoulders").length, 1);
  assert.equal(searchProseIndex(INDEX, "lantern shoulders")[0].slug, "the-first-lantern");
  assert.equal(searchProseIndex(INDEX, "lantern submarine").length, 0);
  assert.deepEqual(searchProseIndex(INDEX, ""), []);
  assert.equal(searchProseIndex(INDEX, "the", 1).length, 1);
});

test("snippets centre the match and add an ellipsis when clipped", () => {
  const long = "Start " + "word ".repeat(60) + "lantern " + "tail ".repeat(40);
  const snippet = makeSnippet(long, ["lantern"], 80);
  assert.ok(snippet.includes("lantern"));
  assert.ok(snippet.startsWith("…"));
  assert.ok(snippet.endsWith("…"));
  assert.ok(snippet.length <= 90);
  assert.equal(makeSnippet("Short text", ["missing"]), "Short text");
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_PERSONALIZE,
  PERSONALIZE_DEFAULTS,
  cleanPersonalizeValue,
  parsePersonalize,
  personalizeText,
  resolvePersonalize,
  splitPersonalizeTokens,
} from "../lib/personalize.ts";

test("token splitting recognises name and favourite in any case and spacing", () => {
  assert.deepEqual(splitPersonalizeTokens("Hello {{name}}, bring {{ favourite }} today."), [
    { type: "text", text: "Hello " },
    { type: "token", token: "name" },
    { type: "text", text: ", bring " },
    { type: "token", token: "favourite" },
    { type: "text", text: " today." },
  ]);
  assert.deepEqual(splitPersonalizeTokens("No tokens here"), [{ type: "text", text: "No tokens here" }]);
  assert.deepEqual(splitPersonalizeTokens("{{title}} stays"), [{ type: "text", text: "{{title}} stays" }]);
  assert.deepEqual(splitPersonalizeTokens("{{NAME}}"), [{ type: "token", token: "name" }]);
});

test("values are trimmed, collapsed and bounded", () => {
  assert.equal(cleanPersonalizeValue("  Ada   Lovelace  "), "Ada Lovelace");
  assert.equal(cleanPersonalizeValue("x".repeat(60)).length, 40);
  assert.equal(cleanPersonalizeValue(42), "");
  assert.deepEqual(parsePersonalize(null), EMPTY_PERSONALIZE);
  assert.deepEqual(parsePersonalize({ name: " Ada ", favourite: "a red kite" }), {
    name: "Ada",
    favourite: "a red kite",
  });
  assert.deepEqual(parsePersonalize(["Ada"]), EMPTY_PERSONALIZE);
});

test("defaults keep prose grammatical until a reader saves values", () => {
  assert.deepEqual(resolvePersonalize(EMPTY_PERSONALIZE), {
    name: PERSONALIZE_DEFAULTS.name,
    favourite: PERSONALIZE_DEFAULTS.favourite,
    hasName: false,
    hasFavourite: false,
  });
  assert.equal(
    personalizeText("There was a fisherman named {{name}} carrying {{favourite}}.", EMPTY_PERSONALIZE),
    "There was a fisherman named friend carrying favourite thing.",
  );
  assert.equal(
    personalizeText("There was a fisherman named {{name}} carrying {{favourite}}.", {
      name: "Ada",
      favourite: "a red kite",
    }),
    "There was a fisherman named Ada carrying a red kite.",
  );
  const resolved = resolvePersonalize({ name: "Ada", favourite: "" });
  assert.equal(resolved.name, "Ada");
  assert.equal(resolved.favourite, PERSONALIZE_DEFAULTS.favourite);
  assert.equal(resolved.hasName, true);
  assert.equal(resolved.hasFavourite, false);
});

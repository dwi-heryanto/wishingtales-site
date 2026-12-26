import assert from "node:assert/strict";
import test from "node:test";
import {
  ONBOARDING_STEPS,
  isOnboardingDone,
  isPreferredFormat,
  isReadingTime,
  nextOnboardingStep,
  onboardingPrefs,
  shouldShowOnboarding,
  storedGenres,
  toggleGenre,
} from "../lib/onboarding.ts";

test("the card appears until the account marks setup done", () => {
  assert.equal(shouldShowOnboarding(null), false);
  assert.equal(shouldShowOnboarding({}), true);
  assert.equal(shouldShowOnboarding({ onboarding_done: false }), true);
  assert.equal(shouldShowOnboarding({ onboarding_done: true }), false);
  assert.equal(isOnboardingDone({ onboarding_done: "true" }), false);
});

test("the five questions run in order and end cleanly", () => {
  assert.deepEqual(ONBOARDING_STEPS, ["context", "genres", "format", "time", "digest"]);
  assert.equal(nextOnboardingStep("context"), "genres");
  assert.equal(nextOnboardingStep("time"), "digest");
  assert.equal(nextOnboardingStep("digest"), null);
});

test("stored answers are defensive about old JSON", () => {
  assert.deepEqual(storedGenres(["family", 42, "funny"]), ["family", "funny"]);
  assert.deepEqual(storedGenres("family"), []);
  assert.deepEqual(storedGenres(null), []);
  assert.equal(isPreferredFormat("both"), true);
  assert.equal(isPreferredFormat("video"), false);
  assert.equal(isReadingTime("under-10"), true);
  assert.equal(isReadingTime("30"), false);
});

test("genre choices toggle and stop at the cap", () => {
  const one = toggleGenre([], "family");
  assert.deepEqual(one, ["family"]);
  assert.deepEqual(toggleGenre(one, "family"), []);
  const full = ["family", "funny", "fantasy", "mystery", "quest", "spooky"];
  assert.deepEqual(toggleGenre(full, "adventure"), full);
  assert.deepEqual(toggleGenre(["family", "funny"], "adventure"), ["family", "funny", "adventure"]);
});

test("only answered questions become preference keys", () => {
  assert.deepEqual(onboardingPrefs({}), {});
  assert.deepEqual(onboardingPrefs({ favoriteGenres: ["family", "family", "funny"] }), {
    favorite_genres: ["family", "funny"],
  });
  assert.deepEqual(onboardingPrefs({ preferredFormat: "both" }), { preferred_format: "both" });
  assert.deepEqual(onboardingPrefs({ readingTime: "10-20" }), { reading_time: "10-20" });
  assert.deepEqual(onboardingPrefs({ digest: false }), { digest_optin: false });
  assert.deepEqual(onboardingPrefs({ favoriteGenres: [], digest: true }), {
    favorite_genres: [],
    digest_optin: true,
  });
});

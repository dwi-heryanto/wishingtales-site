import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_TONES,
  avatarToneFor,
  favoriteGenresFor,
  initialsFor,
  isReadingGoal,
  profileCardFor,
  profileLineFor,
  profilePatch,
  readerSinceYear,
  readingGoalFor,
  readingGoalLabel,
} from "../lib/profile.ts";

test("initials come from the name, then username, then email", () => {
  assert.equal(initialsFor("Jane Doe", "jane", "jane@example.com"), "JD");
  assert.equal(initialsFor("", "reader_7", "reader@example.com"), "R7");
  assert.equal(initialsFor("", "", "jane.doe@example.com"), "JD");
  assert.equal(initialsFor("", "", ""), "RE");
  assert.equal(initialsFor("Élodie Marchand"), "ÉM");
});

test("avatar tones are deterministic and stay inside the fixed palette", () => {
  const first = avatarToneFor("user-123");
  assert.equal(avatarToneFor("user-123"), first);
  assert.ok(AVATAR_TONES.includes(first));
  assert.equal(avatarToneFor(""), AVATAR_TONES[0]);
  assert.equal(avatarToneFor(undefined), AVATAR_TONES[0]);
  const seen = new Set(["user-1", "user-2", "user-3", "user-4", "user-5", "user-6", "user-7"].map((id) => avatarToneFor(id).background));
  assert.ok(seen.size > 1, "the hash should spread ids across tones");
});

test("reading goals validate and fall back to no goal", () => {
  assert.equal(isReadingGoal("30"), true);
  assert.equal(isReadingGoal("120"), false);
  assert.equal(readingGoalFor({ reading_goal: "60" }), "60");
  assert.equal(readingGoalFor({ reading_goal: "nonsense" }), "none");
  assert.equal(readingGoalFor({ reading_goal: "none" }), "none");
  assert.equal(readingGoalFor(null), "none");
  assert.equal(readingGoalLabel("15"), "15 minutes a week");
  assert.equal(readingGoalLabel("none"), "No goal yet");
});

test("profile line and genres stay defensive about stored preferences", () => {
  assert.equal(profileLineFor({ profile_line: "  Bedtime stories  " }), "Bedtime stories");
  assert.equal(profileLineFor({ profile_line: true }), "");
  assert.equal(profileLineFor(null), "");
  assert.deepEqual(
    favoriteGenresFor({ favorite_genres: ["family", "spaceship", "funny", "mystery", "quest", "spooky", "adventure", "fantasy"] }),
    ["family", "funny", "mystery", "quest", "spooky", "adventure"],
  );
  assert.deepEqual(favoriteGenresFor({ favorite_genres: "family" }), []);
});

test("profile patches send only changed fields and trim the line", () => {
  const current = {
    profileLine: "Quiet nights",
    readingGoal: "30" as const,
    favoriteGenres: ["family", "funny"],
  };
  assert.deepEqual(profilePatch(current, current), {});
  assert.deepEqual(
    profilePatch(current, {
      profileLine: "  Quiet nights  ",
      readingGoal: "30",
      favoriteGenres: ["funny", "family"],
    }),
    {},
  );
  assert.deepEqual(
    profilePatch(current, {
      profileLine: "  Quiet nights  ",
      readingGoal: "60",
      favoriteGenres: ["family", "funny", "adventure"],
    }),
    { reading_goal: "60", favorite_genres: ["family", "funny", "adventure"] },
  );
  assert.deepEqual(
    profilePatch(current, {
      profileLine: "",
      readingGoal: "none",
      favoriteGenres: [],
    }),
    { profile_line: "", reading_goal: "none", favorite_genres: [] },
  );
  assert.deepEqual(
    profilePatch(current, {
      profileLine: "Quiet nights",
      readingGoal: "30",
      favoriteGenres: ["family", "funny", "mystery", "quest", "spooky", "adventure", "fantasy"],
    }),
    { favorite_genres: ["family", "funny", "mystery", "quest", "spooky", "adventure"] },
  );
});

test("the share card view keeps the short line, email and username off", () => {
  const card = profileCardFor({
    id: "user-123",
    name: "Ada Reader",
    createdAt: "2026-12-22T14:24:54.980Z",
    prefs: {
      profile_line: "Private line only",
      favorite_genres: ["family", "funny"],
      reading_goal: "30",
    },
  });
  assert.equal(card.name, "Ada Reader");
  assert.equal(card.initials, "AR");
  assert.equal(card.genres.length, 2);
  assert.equal(card.goal, "30");
  assert.equal(card.goalLabel, "30 minutes a week");
  assert.equal(card.readerSinceYear, 2026);
  assert.equal("profile_line" in card, false);
  assert.equal("username" in card, false);
  assert.equal("email" in card, false);
  assert.equal(readerSinceYear("not-a-date"), null);
  const empty = profileCardFor({ name: "", prefs: {} });
  assert.equal(empty.goalLabel, "Reading at my own pace");
  assert.deepEqual(empty.genres, []);
  assert.equal(empty.readerSinceYear, null);
});

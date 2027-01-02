import assert from "node:assert/strict";
import test from "node:test";
import { profileCardFor } from "../lib/profile.ts";
import { achievementRows, cardFileName, drawProfileCard, quoteBlockTop, quoteFontSize } from "../lib/share-card.ts";

test("card file names are safe and descriptive", () => {
  assert.equal(cardFileName("quote", "the-first-lantern"), "quote-the-first-lantern.png");
  assert.equal(cardFileName("Reading Card"), "reading-card.png");
  assert.equal(cardFileName("quote", "A/B C"), "quote-a-b-c.png");
  assert.equal(cardFileName("!!!"), "card.png");
});

test("quote font size steps down for longer passages", () => {
  assert.equal(quoteFontSize(40), 64);
  assert.equal(quoteFontSize(120), 64);
  assert.equal(quoteFontSize(121), 54);
  assert.equal(quoteFontSize(220), 54);
  assert.equal(quoteFontSize(221), 46);
  assert.equal(quoteFontSize(900), 46);
});

test("long quotes stay above the footer rule and short ones sit in the middle", () => {
  const shortTop = quoteBlockTop(1, 82);
  const longTop = quoteBlockTop(10, 59);
  assert.ok(shortTop > 250);
  assert.equal(shortTop, 526);
  assert.ok(longTop >= 250);
  assert.ok(longTop + 10 * 59 <= 884);
});

test("the reader card wraps an unbroken display name inside the card measure", () => {
  const calls: { text: string; x: number; width: number; font: string }[] = [];
  let font = "16px serif";
  const measure = (text: string) => {
    const size = Number(/(\d+)px/.exec(font)?.[1] ?? 16);
    return { width: text.length * size * 0.62 };
  };
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textBaseline: "top",
    textAlign: "start",
    get font() {
      return font;
    },
    set font(value: string) {
      font = value;
    },
    measureText(text: string) {
      return measure(text);
    },
    fillText(text: string, x: number) {
      calls.push({ text, x, width: measure(text).width, font });
    },
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    arc() {},
    fill() {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  drawProfileCard(
    canvas as unknown as HTMLCanvasElement,
    profileCardFor({
      id: "user-long-name",
      name: "A".repeat(80),
      createdAt: "2026-12-22T14:24:54.980Z",
      prefs: { favorite_genres: ["family", "funny"], reading_goal: "30" },
    }),
  );
  const nameLines = calls.filter((call) => call.x === 320);
  assert.ok(nameLines.length >= 1 && nameLines.length <= 2);
  assert.ok(nameLines.every((call) => call.width <= 620));
  assert.ok(calls.some((call) => call.text === "30 minutes a week"));
  assert.ok(calls.some((call) => call.text === "family · funny"));
  assert.ok(calls.some((call) => call.text === "Reader since 2026"));
});

test("achievement rows show reading totals in readable form", () => {
  const rows = achievementRows({
    totalSeconds: 5400,
    finished: 3,
    streak: 2,
    badges: ["First minute", "First story finished"],
    earned: 2,
    totalBadges: 10,
    dateLabel: "21 December 2026",
  });
  assert.deepEqual(rows, [
    { label: "Total reading", value: "1 h 30 min" },
    { label: "Stories finished", value: "3" },
    { label: "Current streak", value: "2 days" },
    { label: "Badges earned", value: "2 of 10" },
  ]);
});

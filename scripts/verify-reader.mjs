#!/usr/bin/env node
/**
 * Exercises the built site in headless Chrome the way a reader would: change the
 * text size, switch theme, turn on read-aloud mode, read half a story, come back
 * to the home page. Also re-checks the phone widths for horizontal overflow.
 *
 *   pnpm build:fixture && pnpm verify:reader     # or after pnpm build
 *
 * Exits non-zero on failure.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import sharp from "sharp";
import { createReporter, goto, launchBrowser, startStaticServer } from "./lib/browser.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "site", "out");
const PORT = 8123;
const STORY = "/8-12/adventure/the-first-lantern/";

if (!fs.existsSync(OUT)) {
  console.error("site/out does not exist — run pnpm build (or pnpm build:fixture) first.");
  process.exit(1);
}


/** Turns any computed colour into a WCAG contrast ratio, using the browser's own
 *  colour parsing (the themes are authored in OKLCH, which JS cannot convert). */
const CONTRAST_PROBE = `(() => {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  function toRgb(color) {
    ctx.fillStyle = "#010203";
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return [data[0], data[1], data[2]];
  }

  function luminance(rgb) {
    const channel = (value) => {
      const s = value / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  }

  function effectiveBackground(element) {
    let node = element;
    while (node) {
      const background = getComputedStyle(node).backgroundColor;
      if (background && background !== "rgba(0, 0, 0, 0)" && background !== "transparent") return background;
      node = node.parentElement;
    }
    return getComputedStyle(document.body).backgroundColor;
  }

  window.__contrast = (targets) =>
    targets.map(({ selector, label, min }) => {
      const element = document.querySelector(selector);
      if (!element) return { label, missing: true };
      const style = getComputedStyle(element);
      const foreground = toRgb(style.color);
      const background = toRgb(effectiveBackground(element));
      const lightest = Math.max(luminance(foreground), luminance(background));
      const darkest = Math.min(luminance(foreground), luminance(background));
      return {
        label,
        ratio: Math.round(((lightest + 0.05) / (darkest + 0.05)) * 100) / 100,
        min,
        px: Math.round(parseFloat(style.fontSize)),
        weight: style.fontWeight,
      };
    });
})()`;

const STORY_TARGETS = [
  { selector: ".prose p", label: "story text", min: 4.5 },
  { selector: ".reader__summary", label: "standfirst", min: 4.5 },
  { selector: ".reader__meta span", label: "byline and date", min: 4.5 },
  { selector: ".eyebrow", label: "eyebrow label", min: 4.5 },
  { selector: ".controls__summary", label: "settings summary", min: 4.5 },
  { selector: ".control", label: "control label", min: 4.5 },
  { selector: ".reader__end-note a", label: "closing link", min: 4.5 },
  { selector: ".next-up a", label: "next-story link", min: 4.5 },
  { selector: ".ambient__label", label: "ambient label", min: 4.5 },
  { selector: ".ambient__value", label: "ambient value", min: 4.5 },
  { selector: ".offline__status", label: "offline status", min: 4.5 },
];

/*
 * The browse surfaces. The genre counts and the shelf cards are new text at 13–14px, which
 * is small text by WCAG's definition, so they are measured rather than eyeballed — the
 * counts sit on `--ink-faint` and one theme is always the one that fails.
 */
const BROWSE_TARGETS = [
  { selector: ".tag", label: "genre chip", min: 4.5 },
  { selector: ".tag__count", label: "genre chip count", min: 4.5 },
  { selector: ".shelf-card__title", label: "shelf card title", min: 4.5 },
  { selector: ".shelf-card__note", label: "shelf card note", min: 4.5 },
  { selector: ".shelf-card__unit", label: "shelf card unit", min: 4.5 },
  { selector: ".nav__panel-count", label: "nav panel count", min: 4.5 },
];

const TONIGHT_TARGETS = [
  { selector: ".night-pick__summary", label: "night pick summary", min: 4.5 },
  { selector: ".routine__note", label: "routine note", min: 4.5 },
  { selector: ".routine__progress", label: "routine progress", min: 4.5 },
  { selector: ".routine__count", label: "lights-out countdown", min: 4.5 },
];

const HOME_TARGETS = [
  /* The hero band renamed two of these (issue #208): the summary is .hero-band__summary
     and the one ember CTA is .btn--ember. The audit's contract is unchanged — the same
     text roles, measured in every theme. */
  { selector: ".hero-band__summary", label: "featured summary", min: 4.5 },
  { selector: ".featured__meta", label: "featured meta", min: 4.5 },
  { selector: ".card__meta", label: "card meta", min: 4.5 },
  { selector: ".card__title", label: "card title", min: 4.5 },
  { selector: ".entry-list__meta", label: "list meta", min: 4.5 },
  { selector: ".btn--ember", label: "primary button", min: 4.5 },
  { selector: ".section__link", label: "section link", min: 4.5 },
];

async function checkContrast(theme, url, targets, label) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 900, deviceScaleFactor: 2, mobile: true });
  await goto(cdp, server.origin, url);
  // Measure with motion switched off rather than sleeping and hoping. A
  // background colour still animating for a frame reads as the *previous*
  // theme, which produced a false "primary button 1.13:1" on CI while passing
  // locally - identical code, different frame timing.
  await cdp.evaluate(`(() => {
    document.documentElement.setAttribute("data-reader-theme", "${theme}");
    if (!document.getElementById("no-motion-for-measurement")) {
      const style = document.createElement("style");
      style.id = "no-motion-for-measurement";
      style.textContent = "*{transition:none !important;animation:none !important}";
      document.head.appendChild(style);
    }
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await cdp.evaluate(CONTRAST_PROBE);
  const rows = await cdp.evaluate("window.__contrast(" + JSON.stringify(targets) + ")");

  const missing = rows.filter((row) => row.missing).map((row) => row.label);
  const failures = rows.filter((row) => !row.missing && row.ratio < row.min);
  const measured = rows.filter((row) => !row.missing);
  const lowest = measured.reduce((worst, row) => (row.ratio < worst.ratio ? row : worst), measured[0]);

  reporter.check(
    `${theme} · ${label}: all text meets WCAG AA`,
    failures.length === 0 && missing.length === 0,
    failures.length
      ? failures.map((row) => row.label + " " + row.ratio + ":1 (needs " + row.min + ")").join(", ")
      : missing.length
        ? "not found: " + missing.join(", ")
        : `lowest ${lowest.ratio}:1 — ${lowest.label}`,
  );
  return measured;
}

const reporter = createReporter();
const server = await startStaticServer(OUT, PORT);
const { cdp, close } = await launchBrowser({ workspace: ROOT, port: 8124, debuggingPort: 9333 });

try {
  async function samplePaperPixel() {
    const shot = await cdp.send("Page.captureScreenshot", {
      format: "png",
      clip: { x: 4, y: 300, width: 1, height: 1, scale: 1 },
    });
    const { data } = await sharp(Buffer.from(shot.data, "base64"))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return [data[0], data[1], data[2]];
  }

  async function measureTint(theme) {
    await cdp.evaluate(`(() => {
      document.documentElement.setAttribute("data-reader-theme", "${theme}");
      document.documentElement.removeAttribute("data-reader-overlay");
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const base = await samplePaperPixel();
    await cdp.evaluate('document.documentElement.setAttribute("data-reader-overlay", "cream")');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const tinted = await samplePaperPixel();
    const delta = base.reduce((sum, value, index) => sum + Math.abs(value - tinted[index]), 0);
    return { theme, base, tinted, delta };
  }

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // ---- a reading session on the story page ---------------------------------
  // Land on the origin first: localStorage is not reachable from about:blank.
  await goto(cdp, server.origin, "/");
  await cdp.evaluate("localStorage.clear()");
  await goto(cdp, server.origin, STORY);

  const heading = await cdp.evaluate("document.querySelector('h1')?.textContent ?? ''");
  reporter.check("story page renders its title", heading.includes("Lantern"), heading);
  const levelMeta = await cdp.evaluate(
    "[...document.querySelectorAll('.reader__meta span')].map((span) => span.textContent.trim()).find((text) => text.includes('(estimate)')) ?? ''",
  );
  reporter.check(
    "the story page labels the reading level as an estimate",
    /^(Gentle start|Steady reader|Confident reader) \(estimate\)$/.test(levelMeta),
    levelMeta,
  );

  /*
   * The cover is the largest paint on this page, so it must not be lazy; and since issue
   * #114 it is a <picture> offering AVIF and WebP at two sizes, with the JPEG as the
   * fallback for everything else. This reads the markup the browser actually got.
   */
  const cover = await cdp.evaluate(`(() => {
    const img = document.querySelector(".reader__figure img");
    if (!img) return null;
    const picture = img.closest("picture");
    const sources = picture ? [...picture.querySelectorAll("source")] : [];
    return {
      w: img.getAttribute("width"),
      h: img.getAttribute("height"),
      eager: img.getAttribute("loading") !== "lazy",
      priority: img.getAttribute("fetchpriority"),
      types: sources.map((source) => source.getAttribute("type")),
      twoSizes: sources.every((source) => (source.getAttribute("srcset") || "").includes("256w") && (source.getAttribute("srcset") || "").includes("512w")),
    };
  })()`);
  reporter.check(
    "cover is eager, sized, and offered as AVIF and WebP at two sizes",
    cover && cover.w === "512" && cover.h === "768" && cover.eager && cover.priority === "high" &&
      cover.types.includes("image/avif") && cover.types.includes("image/webp") && cover.twoSizes,
    JSON.stringify(cover),
  );

  // ---- Bedtime queue + Media Session ---------------------------------------
  await new Promise((resolve) => setTimeout(resolve, 100));
  const audioStart = await cdp.evaluate(`(() => {
    const summary = document.querySelector(".audio-queue__summary");
    const seek = document.querySelector(".story-audio__seek");
    const volume = document.querySelector(".ambient__volume");
    return {
      player: Boolean(document.querySelector(".story-audio")),
      summary: (summary?.textContent || "").replace(/\\s+/g, " ").trim(),
      metaTitle: (() => { try { return navigator.mediaSession?.metadata?.title ?? null; } catch { return null; } })(),
      seekText: seek?.getAttribute("aria-valuetext") ?? "",
      volumeText: volume?.getAttribute("aria-valuetext") ?? "",
    };
  })()`);
  reporter.check(
    "a narrated story renders the player and an empty bedtime queue",
    audioStart.player &&
      audioStart.summary.includes("Bedtime queue") &&
      audioStart.summary.includes("empty") &&
      audioStart.metaTitle === "The First Lantern",
    JSON.stringify(audioStart),
  );
  reporter.check(
    "audio and ambient ranges expose human value text",
    audioStart.seekText.includes(" of ") && /^\d+%$/.test(audioStart.volumeText),
    JSON.stringify({ seekText: audioStart.seekText, volumeText: audioStart.volumeText }),
  );

  await cdp.evaluate("document.querySelector('.audio-queue__summary').click()");
  const suggestionTitles = await cdp.evaluate(
    "[...document.querySelectorAll('.audio-queue__suggestion .audio-queue__link')].map((a) => a.textContent.trim())",
  );
  reporter.check(
    "the queue offers other narrated stories to add",
    suggestionTitles.length >= 1 && suggestionTitles.some((title) => title.includes("Tin Whistle") || title.includes("Fisherman")),
    JSON.stringify(suggestionTitles),
  );

  await cdp.evaluate("document.querySelector('.audio-queue__add').click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const queued = await cdp.evaluate(`(() => {
    const items = JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]");
    return {
      items,
      count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
      next: Boolean(document.querySelector(".story-audio__buttons button[aria-label^='Play next']")),
      heights: [...document.querySelectorAll(".audio-queue__summary, .audio-queue__add, .audio-queue__remove")].map(
        (el) => Math.round(el.getBoundingClientRect().height),
      ),
    };
  })()`);
  reporter.check(
    "adding a story fills the queue, shows Next, and keeps 44px controls",
    queued.items.length === 1 &&
      queued.count === "1 up next" &&
      queued.next &&
      queued.heights.every((height) => height >= 44),
    JSON.stringify(queued),
  );

  const queuedSlug = queued.items[0].slug;
  const queuedTitle = queued.items[0].title;
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const queuedReload = await cdp.evaluate(`(() => ({
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]").length,
  }))()`);
  reporter.check(
    "the bedtime queue survives a reload",
    queuedReload.count === "1 up next" && queuedReload.stored === 1,
    JSON.stringify(queuedReload),
  );

  // Opening a queued story's link must remove it from the queue, not replay itself.
  await cdp.evaluate("document.querySelector('.audio-queue__summary').click()");
  await cdp.evaluate("document.querySelector('.audio-queue__item .audio-queue__link').click()");
  let arrivedQueued = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const path = await cdp.evaluate("location.pathname");
    if (path.includes(queuedSlug)) {
      arrivedQueued = true;
      break;
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 150));
  const queuedPage = await cdp.evaluate(`(() => ({
    path: location.pathname,
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]").length,
  }))()`);
  reporter.check(
    "opening a queued story removes it from the queue instead of replaying itself",
    arrivedQueued && queuedPage.path.includes(queuedSlug) && queuedPage.count === "empty" && queuedPage.stored === 0,
    JSON.stringify(queuedPage),
  );
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Re-add for the auto-advance check.
  await cdp.evaluate("document.querySelector('.audio-queue__summary').click()");
  await cdp.evaluate("document.querySelector('.audio-queue__add').click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  await cdp.evaluate(`(() => {
    const audio = document.querySelector(".story-audio audio");
    if (audio) audio.play = () => Promise.resolve();
    audio?.dispatchEvent(new Event("ended"));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const advanced = await cdp.evaluate(`(() => ({
    stored: JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]").length,
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    title: document.querySelector(".story-audio__title")?.textContent.trim() ?? "",
    metaTitle: (() => { try { return navigator.mediaSession?.metadata?.title ?? null; } catch { return null; } })(),
    src: document.querySelector(".story-audio audio")?.src ?? "",
  }))()`);
  reporter.check(
    "the queue auto-advances and Media Session follows the new story",
    advanced.stored === 0 &&
      advanced.count === "empty" &&
      advanced.title.includes(queuedTitle) &&
      advanced.metaTitle === queuedTitle &&
      advanced.src.includes(queuedSlug + ".mp3"),
    JSON.stringify({ ...advanced, queuedTitle, queuedSlug }),
  );

  // Remove and Clear keep the list and storage in step.
  await cdp.evaluate("document.querySelector('.audio-queue__add')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const removeBefore = await cdp.evaluate(
    "JSON.parse(localStorage.getItem('wt:audio:queue') ?? '[]').length",
  );
  await cdp.evaluate("document.querySelector('.audio-queue__remove')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const removeAfter = await cdp.evaluate(`(() => ({
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]").length,
  }))()`);
  await cdp.evaluate("document.querySelector('.audio-queue__add')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const clearBefore = await cdp.evaluate(
    "JSON.parse(localStorage.getItem('wt:audio:queue') ?? '[]').length",
  );
  await cdp.evaluate("document.querySelector('.audio-queue__button')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const clearAfter = await cdp.evaluate(`(() => ({
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:audio:queue") ?? "[]").length,
  }))()`);
  reporter.check(
    "queue Remove and Clear update the list and storage",
    removeBefore === 1 &&
      removeAfter.count === "empty" &&
      removeAfter.stored === 0 &&
      clearBefore === 1 &&
      clearAfter.count === "empty" &&
      clearAfter.stored === 0,
    JSON.stringify({ removeBefore, removeAfter, clearBefore, clearAfter }),
  );

  // A blocked localStorage must not break the in-memory queue.
  await cdp.evaluate(`(() => {
    window.__originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      throw new DOMException("blocked", "QuotaExceededError");
    };
  })()`);
  await cdp.evaluate("document.querySelector('.audio-queue__add')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const memoryAdded = await cdp.evaluate(`(() => ({
    count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
    items: [...document.querySelectorAll(".audio-queue__item .audio-queue__link")].map((a) => a.textContent.trim()),
  }))()`);
  await cdp.evaluate("document.querySelector('.audio-queue__remove')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const memoryRemoved = await cdp.evaluate(
    "document.querySelector('.audio-queue__count')?.textContent.trim() ?? ''",
  );
  await cdp.evaluate("if (window.__originalSetItem) Storage.prototype.setItem = window.__originalSetItem");
  reporter.check(
    "the queue still works in memory when localStorage is unavailable",
    memoryAdded.count === "1 up next" &&
      memoryAdded.items.length === 1 &&
      memoryRemoved === "empty",
    JSON.stringify({ memoryAdded, memoryRemoved }),
  );

  // A corrupt queue and a queue that contains the current page story are sanitized.
  await cdp.evaluate(`localStorage.setItem("wt:audio:queue", JSON.stringify([
    { slug: "the-first-lantern", title: "The First Lantern", url: "/8-12/adventure/the-first-lantern/", seconds: 90 },
    { slug: "the-first-lantern", title: "Duplicate", url: "/8-12/adventure/the-first-lantern/", seconds: 90 },
    { slug: "bad-url", title: "Bad", url: "https://evil.example/", seconds: 10 }
  ]))`);
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));
  const sanitized = await cdp.evaluate(`(() => {
    const raw = localStorage.getItem("wt:audio:queue");
    return {
      count: document.querySelector(".audio-queue__count")?.textContent.trim() ?? "",
      stored: raw === null ? null : JSON.parse(raw),
    };
  })()`);
  reporter.check(
    "a corrupt queue and a queued current story are sanitized",
    sanitized.count === "empty" && Array.isArray(sanitized.stored) && sanitized.stored.length === 0,
    JSON.stringify(sanitized),
  );

  // ---- Ambient soundscape mixer ---------------------------------------------
  const ambientStart = await cdp.evaluate(`(() => {
    const select = document.querySelector(".ambient__select");
    return {
      present: Boolean(select),
      options: select ? [...select.options].map((option) => option.value) : [],
      scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
    };
  })()`);
  reporter.check(
    "the narrated player offers the ambient scenes",
    ambientStart.present &&
      ambientStart.options.join(",") === "off,rain,ocean,wind,fire" &&
      ambientStart.scene === "off",
    JSON.stringify(ambientStart),
  );

  await cdp.evaluate(`(() => {
    const select = document.querySelector(".ambient__select");
    if (!select) return;
    select.value = "rain";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const ambientRain = await cdp.evaluate(`(() => ({
    scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
    stored: localStorage.getItem("wt:ambient:scene"),
    selected: document.querySelector(".ambient__select")?.value ?? null,
  }))()`);
  reporter.check(
    "choosing an ambient scene persists it",
    ambientRain.scene === "rain" && ambientRain.stored === "rain" && ambientRain.selected === "rain",
    JSON.stringify(ambientRain),
  );

  await cdp.evaluate(`(() => {
    const range = document.querySelector(".ambient__volume");
    if (!range) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(range, "60");
    range.dispatchEvent(new Event("input", { bubbles: true }));
    range.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const ambientVolume = await cdp.evaluate(`(() => ({
    stored: localStorage.getItem("wt:ambient:volume"),
    value: document.querySelector(".ambient__volume")?.value ?? null,
    label: document.querySelector(".ambient__value")?.textContent.trim() ?? "",
  }))()`);
  reporter.check(
    "the ambient volume slider updates and persists",
    ambientVolume.stored === "60" && ambientVolume.value === "60" && ambientVolume.label === "60%",
    JSON.stringify(ambientVolume),
  );

  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));
  const ambientReload = await cdp.evaluate(`(() => ({
    scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
    selected: document.querySelector(".ambient__select")?.value ?? null,
    volume: document.querySelector(".ambient__volume")?.value ?? null,
  }))()`);
  reporter.check(
    "ambient scene and volume survive a reload",
    ambientReload.scene === "rain" && ambientReload.selected === "rain" && ambientReload.volume === "60",
    JSON.stringify(ambientReload),
  );

  await cdp.evaluate(`(() => {
    const select = document.querySelector(".ambient__select");
    if (select) {
      select.value = "off";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    localStorage.removeItem("wt:ambient:scene");
    localStorage.removeItem("wt:ambient:volume");
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 80));

  // The sleep timer covers the longer bedtime queue sessions.
  const timerLabels = [];
  for (let step = 0; step < 5; step += 1) {
    await cdp.evaluate(`(() => {
      const button = [...document.querySelectorAll(".story-audio__buttons button")].find(
        (b) => b.textContent.trim() === "Sleep" || /^\\d+ min$/.test(b.textContent.trim()),
      );
      button?.click();
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 30));
    timerLabels.push(
      await cdp.evaluate(`(() => {
        const button = [...document.querySelectorAll(".story-audio__buttons button")].find(
          (b) => b.textContent.trim() === "Sleep" || /^\\d+ min$/.test(b.textContent.trim()),
        );
        return button ? button.textContent.trim() : "";
      })()`),
    );
  }
  reporter.check(
    "the sleep timer steps through 5, 15, 30 and 60 minutes",
    JSON.stringify(timerLabels) === JSON.stringify(["5 min", "15 min", "30 min", "60 min", "Sleep"]),
    JSON.stringify(timerLabels),
  );

  // ---- Ambient engine lifecycle (stubbed Web Audio) --------------------------
  const injected = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const log = { contexts: 0, resumes: 0, closes: 0, starts: 0, stops: 0, targets: [] };
      window.__ambientLog = log;
      class Param {
        constructor(value = 0) { this.value = value; }
        setValueAtTime(value) { this.value = value; }
        linearRampToValueAtTime(value) { this.value = value; }
        setTargetAtTime(value) { this.value = value; log.targets.push(Number(value.toFixed(3))); }
        cancelScheduledValues() {}
      }
      class Node {
        connect(destination) { return destination && typeof destination.connect === "function" ? destination : this; }
        disconnect() {}
      }
      class Gain extends Node { constructor() { super(); this.gain = new Param(); } }
      class Filter extends Node { constructor() { super(); this.frequency = new Param(); this.Q = new Param(); this.type = ""; } }
      class Source extends Node {
        constructor() { super(); this.buffer = null; this.loop = false; }
        start() { log.starts += 1; }
        stop() { log.stops += 1; }
      }
      class Oscillator extends Node {
        constructor() { super(); this.frequency = new Param(); this.type = "sine"; }
        start() { log.starts += 1; }
        stop() { log.stops += 1; }
      }
      class FakeAudioContext {
        constructor() { log.contexts += 1; this.state = "suspended"; this.currentTime = 0; this.sampleRate = 44100; this.destination = new Node(); }
        createGain() { return new Gain(); }
        createBiquadFilter() { return new Filter(); }
        createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
        createBufferSource() { return new Source(); }
        createOscillator() { return new Oscillator(); }
        resume() { log.resumes += 1; this.state = "running"; return Promise.resolve(); }
        close() { log.closes += 1; this.state = "closed"; return Promise.resolve(); }
      }
      window.AudioContext = FakeAudioContext;
    })();`,
  });
  await cdp.evaluate("localStorage.setItem('wt:ambient:scene', 'rain'); localStorage.setItem('wt:ambient:volume', '40')");
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const ambientCreated = await cdp.evaluate(`(() => ({
    log: { ...window.__ambientLog, targets: [...window.__ambientLog.targets] },
    scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
  }))()`);
  reporter.check(
    "a restored ambient scene creates one AudioContext and starts its graph",
    ambientCreated.scene === "rain" && ambientCreated.log.contexts === 1 && ambientCreated.log.starts > 0,
    JSON.stringify(ambientCreated),
  );

  await cdp.evaluate("document.querySelector('.story-audio audio')?.dispatchEvent(new Event('play'))");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const ambientPlaying = await cdp.evaluate(`(() => ({
    log: { ...window.__ambientLog, targets: [...window.__ambientLog.targets] },
    scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
  }))()`);
  reporter.check(
    "starting narration resumes the context and ducks the ambient mix",
    ambientPlaying.scene === "rain" &&
      ambientPlaying.log.resumes >= 1 &&
      ambientPlaying.log.targets.at(-1) <= 0.08,
    JSON.stringify(ambientPlaying),
  );

  const ambientBeforeSwitch = ambientPlaying.log;
  await cdp.evaluate(`(() => {
    const select = document.querySelector(".ambient__select");
    if (!select) return;
    select.value = "wind";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  const ambientSwitched = await cdp.evaluate(`(() => ({
    ...window.__ambientLog,
    targets: [...window.__ambientLog.targets],
    scene: document.querySelector(".ambient")?.getAttribute("data-scene") ?? null,
  }))()`);
  reporter.check(
    "switching ambient scenes stops the old graph and starts the new one",
    ambientSwitched.scene === "wind" &&
      ambientSwitched.stops > ambientBeforeSwitch.stops &&
      ambientSwitched.starts > ambientBeforeSwitch.starts,
    JSON.stringify({ before: ambientBeforeSwitch, after: ambientSwitched }),
  );

  await cdp.evaluate(`(() => {
    const button = [...document.querySelectorAll(".story-audio__buttons button")].find(
      (b) => b.textContent.trim() === "Sleep" || /^\\d+ min$/.test(b.textContent.trim()),
    );
    button?.click();
    window.__realDateNow = Date.now;
    Date.now = () => window.__realDateNow() + 311000;
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 400));
  await cdp.evaluate("Date.now = window.__realDateNow");
  const ambientFaded = await cdp.evaluate(`(() => ({
    targets: [...window.__ambientLog.targets],
    timer: [...document.querySelectorAll(".story-audio__buttons button")].find(
      (b) => b.textContent.trim() === "Sleep" || /^\\d+ min$/.test(b.textContent.trim()),
    )?.textContent.trim() ?? null,
  }))()`);
  reporter.check(
    "the sleep timer fades the ambient mix to silence",
    ambientFaded.timer === "Sleep" && ambientFaded.targets.at(-1) === 0,
    JSON.stringify(ambientFaded),
  );

  await cdp.evaluate("document.querySelector('.story-audio audio')?.dispatchEvent(new Event('play'))");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const ambientRestored = await cdp.evaluate(`(() => ({
    targets: [...window.__ambientLog.targets],
    resumes: window.__ambientLog.resumes,
  }))()`);
  reporter.check(
    "starting narration after the timer restores the ambient mix",
    ambientRestored.targets.at(-1) > 0 && ambientRestored.targets.at(-1) <= 0.08,
    JSON.stringify(ambientRestored),
  );

  await cdp.evaluate("document.querySelector('.wordmark')?.click()");
  let leftStory = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const path = await cdp.evaluate("location.pathname");
    if (path === "/") {
      leftStory = true;
      break;
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 120));
  const ambientClosed = await cdp.evaluate("window.__ambientLog?.closes ?? -1");
  reporter.check(
    "leaving the story closes the ambient AudioContext",
    leftStory && ambientClosed >= 1,
    JSON.stringify({ leftStory, ambientClosed }),
  );

  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: injected.identifier });
  await cdp.evaluate("localStorage.removeItem('wt:ambient:scene'); localStorage.removeItem('wt:ambient:volume')");
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));

  /*
   * Native radios (ADR-0009): the old "S / M / L" buttons carried their name in a
   * `title` and had no group semantics. The control is now an input whose accessible
   * name is the thing it does, so the probe clicks the input the way a reader would.
   */
  await cdp.evaluate("document.querySelector('input[name=\"reader-scale\"][aria-label=\"Larger text\"]').click()");
  const scaleAfter = await cdp.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--reader-scale').trim()");
  const storedScale = await cdp.evaluate("localStorage.getItem('wt:scale')");
  const proseSize = await cdp.evaluate("getComputedStyle(document.querySelector('.prose')).fontSize");
  reporter.check("larger text changes the prose size and is stored", scaleAfter === "1.26" && storedScale === "1.26", `scale=${scaleAfter} prose=${proseSize}`);

  await cdp.evaluate("document.querySelector('input[name=\"reader-leading\"][aria-label=\"Loose spacing\"]').click()");
  const leading = await cdp.evaluate("getComputedStyle(document.querySelector('.prose')).lineHeight");
  reporter.check("line spacing control applies", Number.parseFloat(leading) > 30, `line-height=${leading}`);

  // Force light first so the switch is observable, and let the frame settle:
  // colours still animate for one frame even under reduced motion, so an
  // immediate read returns the previous value.
  const paperLightness = `(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const rgb = (color) => {
      ctx.fillStyle = "#010203";
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    };
    const [r, g, b] = rgb(getComputedStyle(document.body).backgroundColor);
    return Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 100) / 100;
  })()`;

  await cdp.evaluate('document.documentElement.setAttribute("data-reader-theme", "light")');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const lightPaper = await cdp.evaluate(paperLightness);

  /* Selecting the theme that is already applied fires no change event, so force the
     light choice first: on a dark-OS machine the pre-paint script has already chosen
     dark, and a click on the checked dark radio would be a no-op. */
  await cdp.evaluate("document.querySelector('input[name=\"reader-theme\"][value=\"light\"]').click()");
  await new Promise((resolve) => setTimeout(resolve, 250));
  await cdp.evaluate("document.querySelector('input[name=\"reader-theme\"][value=\"dark\"]').click()");
  await new Promise((resolve) => setTimeout(resolve, 250));
  const theme = await cdp.evaluate("document.documentElement.getAttribute('data-reader-theme')");
  const storedTheme = await cdp.evaluate("localStorage.getItem('wt:theme')");
  const darkPaper = await cdp.evaluate(paperLightness);
  reporter.check(
    "dark theme applies, repaints and is stored",
    theme === "dark" && storedTheme === "dark" && darkPaper < lightPaper - 40,
    `paper lightness ${lightPaper} -> ${darkPaper}`,
  );

  // ---- accessibility comfort controls ---------------------------------------
  await cdp.evaluate("document.querySelector('.controls > .controls__summary').click()");
  await new Promise((resolve) => setTimeout(resolve, 60));
  await cdp.evaluate("document.querySelector('.controls__comfort > summary').click()");
  await new Promise((resolve) => setTimeout(resolve, 60));
  const comfortApplied = await cdp.evaluate(`(async () => {
    const prose = document.querySelector(".prose");
    const serifFamily = getComputedStyle(prose).fontFamily;
    const find = (label) => [...document.querySelectorAll(".controls button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent.trim()) === label);
    find("Sans serif").click();
    find("Letter spacing").click();
    find("Word spacing").click();
    find("Reading ruler").click();
    find("Reduce motion").click();
    const tint = [...document.querySelectorAll(".controls button")].find((b) => b.textContent.startsWith("Tint:"));
    tint.click();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const after = getComputedStyle(prose);
    const comfortSummary = document.querySelector(".controls__comfort > summary");
    const targets = [comfortSummary, ...document.querySelectorAll(".controls__comfort-panel button")].map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        label: element.getAttribute("aria-label") ?? element.textContent.trim(),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        visible: rect.width > 0 && rect.height > 0,
      };
    });
    return {
      outerOpen: document.querySelector("details.controls").open,
      targets,
      serifFamily,
      fontFamily: after.fontFamily,
      letterSpacing: after.letterSpacing,
      wordSpacingPx: after.wordSpacing,
      font: document.documentElement.getAttribute("data-reader-font"),
      tracking: document.documentElement.getAttribute("data-reader-tracking"),
      wordSpacing: document.documentElement.getAttribute("data-reader-word-spacing"),
      overlay: document.documentElement.getAttribute("data-reader-overlay"),
      overlayPseudo: getComputedStyle(document.body, "::after").content,
      ruler: document.documentElement.getAttribute("data-reader-ruler"),
      motion: document.documentElement.getAttribute("data-reduce-motion"),
      rulerElement: Boolean(document.querySelector(".reading-ruler")),
      tintLabel: tint.textContent.trim(),
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      transitionDuration: getComputedStyle(document.querySelector(".control")).transitionDuration,
      stored: ["wt:font", "wt:tracking", "wt:word-spacing", "wt:overlay", "wt:ruler", "wt:reduce-motion"].map((key) => localStorage.getItem(key)),
    };
  })()`);
  const tintLight = await measureTint("light");
  const tintDark = await measureTint("dark");
  const tintDusk = await measureTint("dusk");
  const rulerY = await cdp.evaluate(`(async () => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientY: 240, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 80));
    return document.documentElement.style.getPropertyValue("--reader-ruler-y").trim();
  })()`);
  reporter.check(
    "comfort controls apply font, spacing, tint, ruler and reduced motion",
    comfortApplied.font === "sans" &&
      comfortApplied.tracking === "wide" &&
      comfortApplied.wordSpacing === "wide" &&
      comfortApplied.overlay === "cream" &&
      comfortApplied.ruler === "on" &&
      comfortApplied.motion === "on" &&
      comfortApplied.rulerElement &&
      comfortApplied.tintLabel === "Tint: Cream" &&
      comfortApplied.fontFamily !== comfortApplied.serifFamily &&
      comfortApplied.fontFamily.includes("sans-serif") &&
      Number.parseFloat(comfortApplied.letterSpacing) > 0 &&
      Number.parseFloat(comfortApplied.wordSpacingPx) > 0 &&
      comfortApplied.overlayPseudo !== "none" &&
      comfortApplied.overlayPseudo !== "normal" &&
      comfortApplied.overlayPseudo.length > 0 &&
      comfortApplied.scrollBehavior === "auto" &&
      Number.parseFloat(comfortApplied.transitionDuration) < 0.01 &&
      comfortApplied.stored.every(Boolean) &&
      tintLight.delta > 8 &&
      tintDark.delta > 8 &&
      tintDusk.delta > 8 &&
      rulerY === "240px",
    JSON.stringify({ ...comfortApplied, tintLight, tintDark, tintDusk, rulerY }),
  );
  reporter.check(
    "comfort controls are visible on a phone and meet the 44px touch target",
    comfortApplied.outerOpen === true &&
      comfortApplied.targets?.every((target) => target.visible && target.width >= 44 && target.height >= 44),
    JSON.stringify({ outerOpen: comfortApplied.outerOpen, targets: comfortApplied.targets }),
  );

  const prepaintProbe = await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__comfortAttrAt = 0;
      const check = () => {
        if (!window.__comfortAttrAt && document.documentElement && document.documentElement.getAttribute("data-reader-font") === "sans") {
          window.__comfortAttrAt = performance.now();
        }
      };
      new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true });
      check();
    })();`,
  });
  await goto(cdp, server.origin, STORY);
  await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: prepaintProbe.identifier });
  let comfortRestored = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    comfortRestored = await cdp.evaluate(`(() => ({
      font: document.documentElement.getAttribute("data-reader-font"),
      tracking: document.documentElement.getAttribute("data-reader-tracking"),
      wordSpacing: document.documentElement.getAttribute("data-reader-word-spacing"),
      overlay: document.documentElement.getAttribute("data-reader-overlay"),
      ruler: document.documentElement.getAttribute("data-reader-ruler"),
      motion: document.documentElement.getAttribute("data-reduce-motion"),
      rulerElement: Boolean(document.querySelector(".reading-ruler")),
      attrAt: window.__comfortAttrAt,
      fcp: performance.getEntriesByType("paint").find((entry) => entry.name === "first-contentful-paint")?.startTime ?? null,
    }))()`);
    if (comfortRestored.rulerElement && comfortRestored.attrAt) break;
  }
  reporter.check(
    "comfort settings are applied before paint on the next page load",
    comfortRestored?.font === "sans" &&
      comfortRestored.tracking === "wide" &&
      comfortRestored.wordSpacing === "wide" &&
      comfortRestored.overlay === "cream" &&
      comfortRestored.ruler === "on" &&
      comfortRestored.motion === "on" &&
      comfortRestored.rulerElement &&
      comfortRestored.attrAt > 0 &&
      (comfortRestored.fcp === null || comfortRestored.attrAt <= comfortRestored.fcp + 1),
    JSON.stringify(comfortRestored),
  );

  // Clean up so later checks see the plain reader.
  await cdp.evaluate(`(() => {
    ["wt:font", "wt:tracking", "wt:word-spacing", "wt:overlay", "wt:ruler", "wt:reduce-motion"].forEach((key) => localStorage.removeItem(key));
    ["data-reader-font", "data-reader-tracking", "data-reader-word-spacing", "data-reader-overlay", "data-reader-ruler", "data-reduce-motion"].forEach((name) => document.documentElement.removeAttribute(name));
  })()`);
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));

  await cdp.evaluate("[...document.querySelectorAll('.controls button')].find((b) => b.textContent.includes('Read-aloud')).click()");
  const readAloud = await cdp.evaluate(`(() => {
    const toggle = [...document.querySelectorAll(".controls button")].find((button) => button.textContent.trim() === "Read-aloud mode");
    return {
      mode: document.documentElement.getAttribute("data-mode"),
      stored: localStorage.getItem("wt:mode"),
      header: getComputedStyle(document.querySelector(".header")).display,
      footer: getComputedStyle(document.querySelector(".footer")).display,
      label: toggle?.textContent.trim() ?? "",
      pressed: toggle?.getAttribute("aria-pressed") ?? "",
    };
  })()`);
  reporter.check(
    "read-aloud mode hides the chrome",
    readAloud.mode === "read-aloud" &&
      readAloud.header === "none" &&
      readAloud.footer === "none" &&
      readAloud.label === "Read-aloud mode" &&
      readAloud.pressed === "true",
    JSON.stringify(readAloud),
  );

  // ---- Bedtime Mode: dim reading surface + teleprompter --------------------
  // Start from the light theme so the bedtime palette has to darken the page itself.
  await cdp.evaluate('document.querySelector(\'input[name="reader-theme"][value="light"]\').click()');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const bedtimeLightPaper = await cdp.evaluate(paperLightness);
  await cdp.evaluate("[...document.querySelectorAll('.controls button')].find((b) => b.textContent.includes('Bedtime mode')).click()");
  await new Promise((resolve) => setTimeout(resolve, 150));
  const bedtimeDarkPaper = await cdp.evaluate(paperLightness);
  const bedtime = await cdp.evaluate(`(() => {
    const toolbar = document.querySelector(".bedtime");
    return {
      mode: document.documentElement.getAttribute("data-mode"),
      stored: localStorage.getItem("wt:mode"),
      header: getComputedStyle(document.querySelector(".header")).display,
      controls: getComputedStyle(document.querySelector(".controls")).display,
      toolbar: Boolean(toolbar),
      wake: toolbar ? toolbar.getAttribute("data-wake-lock") : null,
      paper: getComputedStyle(document.body).backgroundColor,
      meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
    };
  })()`);
  reporter.check(
    "bedtime mode hides the chrome and shows its toolbar",
    bedtime.mode === "bedtime" &&
      bedtime.stored === "bedtime" &&
      bedtime.header === "none" &&
      bedtime.controls === "none" &&
      bedtime.toolbar &&
      bedtime.paper !== "rgba(0, 0, 0, 0)" &&
      bedtime.meta === "#1a1410" &&
      (bedtime.wake === "held" || bedtime.wake === "unavailable") &&
      bedtimeDarkPaper < bedtimeLightPaper - 40,
    JSON.stringify({ ...bedtime, bedtimeLightPaper, bedtimeDarkPaper }),
  );

  await cdp.evaluate(CONTRAST_PROBE);
  const bedtimeContrast = await cdp.evaluate(
    "window.__contrast([{ selector: '.prose p', label: 'bedtime prose', min: 4.5 }, { selector: '.bedtime__button', label: 'bedtime button', min: 4.5 }, { selector: '.bedtime__hint', label: 'bedtime hint', min: 4.5 }])",
  );
  reporter.check(
    "bedtime palette text meets WCAG AA",
    bedtimeContrast.every((row) => !row.missing && row.ratio >= row.min),
    JSON.stringify(bedtimeContrast),
  );

  await cdp.evaluate("window.scrollTo(0, 0)");
  await cdp.evaluate("[...document.querySelectorAll('.bedtime button')].find((b) => b.textContent.includes('Start scrolling')).click()");
  await new Promise((resolve) => setTimeout(resolve, 600));
  const bedtimeScroll = await cdp.evaluate(`(() => ({
    y: Math.round(window.scrollY),
    labels: [...document.querySelectorAll(".bedtime button")].map((b) => b.textContent.trim()),
  }))()`);
  reporter.check(
    "bedtime auto-scroll advances the story",
    bedtimeScroll.y > 0 && bedtimeScroll.labels.some((label) => label.includes("Pause scrolling")),
    JSON.stringify(bedtimeScroll),
  );

  await cdp.evaluate("document.querySelector('.prose p')?.click()");
  const bedtimePaused = await cdp.evaluate(
    "[...document.querySelectorAll('.bedtime button')].some((b) => b.textContent.includes('Start scrolling'))",
  );
  reporter.check("tapping the story pauses auto-scroll", bedtimePaused, String(bedtimePaused));

  await cdp.evaluate("[...document.querySelectorAll('.bedtime button')].find((b) => b.textContent.startsWith('Speed:')).click()");
  const bedtimeSpeed = await cdp.evaluate("localStorage.getItem('wt:bedtime-speed')");
  reporter.check("bedtime scroll speed is stored", bedtimeSpeed !== null, bedtimeSpeed ?? "null");

  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await new Promise((resolve) => setTimeout(resolve, 150));
  const bedtimeExited = await cdp.evaluate(`(() => ({
    mode: document.documentElement.getAttribute("data-mode"),
    stored: localStorage.getItem("wt:mode"),
    header: getComputedStyle(document.querySelector(".header")).display,
    controls: getComputedStyle(document.querySelector(".controls")).display,
    toolbar: Boolean(document.querySelector(".bedtime")),
    meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
  }))()`);
  reporter.check(
    "Escape exits bedtime mode and restores the page chrome",
    bedtimeExited.mode === null &&
      bedtimeExited.stored === "normal" &&
      bedtimeExited.header !== "none" &&
      bedtimeExited.controls !== "none" &&
      !bedtimeExited.toolbar &&
      bedtimeExited.meta === "#f7f2ea",
    JSON.stringify(bedtimeExited),
  );

  // Restore the dark theme the later checks expect.
  await cdp.evaluate('document.querySelector(\'input[name="reader-theme"][value="dark"]\').click()');
  await new Promise((resolve) => setTimeout(resolve, 250));

  // A stored bedtime preference must survive a full reload on a story, carry over to
  // the next story, and never hide the header on a non-story page.
  await cdp.evaluate('localStorage.setItem("wt:mode", "bedtime")');
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const bedtimeReload = await cdp.evaluate(`(() => ({
    mode: document.documentElement.getAttribute("data-mode"),
    toolbar: Boolean(document.querySelector(".bedtime")),
    meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
  }))()`);
  reporter.check(
    "bedtime mode persists across a full reload on a story",
    bedtimeReload.mode === "bedtime" && bedtimeReload.toolbar && bedtimeReload.meta === "#1a1410",
    JSON.stringify(bedtimeReload),
  );
  await goto(cdp, server.origin, "/browse/");
  await new Promise((resolve) => setTimeout(resolve, 150));
  const bedtimeBrowse = await cdp.evaluate(`(() => ({
    mode: document.documentElement.getAttribute("data-mode"),
    header: getComputedStyle(document.querySelector(".header")).display,
    meta: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
  }))()`);
  reporter.check(
    "a stored bedtime preference leaves non-story pages untouched",
    bedtimeBrowse.mode === "bedtime" && bedtimeBrowse.header !== "none" && bedtimeBrowse.meta === "#1c1815",
    JSON.stringify(bedtimeBrowse),
  );
  await cdp.evaluate('localStorage.removeItem("wt:mode")');
  await goto(cdp, server.origin, STORY);

  await cdp.evaluate("document.documentElement.removeAttribute('data-mode')");
  await cdp.evaluate("window.scrollTo(0, Math.round(document.documentElement.scrollHeight * 0.45))");
  await new Promise((resolve) => setTimeout(resolve, 400));
  const progress = await cdp.evaluate(`(() => {
    const bar = document.querySelector("[data-progress-bar] .progress__bar");
    const stored = JSON.parse(localStorage.getItem("wt:progress") ?? "{}");
    const entry = Object.values(stored)[0];
    return { width: bar ? getComputedStyle(bar).getPropertyValue("--progress").trim() : null, pct: entry ? entry.pct : null };
  })()`);
  reporter.check("progress bar advances and is remembered", Number.parseFloat(progress.width) > 5 && progress.pct > 5, JSON.stringify(progress));

  // ---- settings survive a real navigation ----------------------------------
  await goto(cdp, server.origin, "/");
  const restored = await cdp.evaluate(`(() => ({
    theme: document.documentElement.getAttribute("data-reader-theme"),
    scale: getComputedStyle(document.documentElement).getPropertyValue("--reader-scale").trim(),
  }))()`);
  reporter.check("stored settings are applied on load, untouched", restored.theme === "dark" && restored.scale === "1.26", JSON.stringify(restored));

  const resumeTitle = await cdp.evaluate(`(() => {
    const section = [...document.querySelectorAll("section")].find((s) => s.textContent.includes("Carry on reading"));
    return section ? section.querySelector("a")?.textContent ?? "" : "";
  })()`);
  reporter.check("home offers to carry on reading, naming the story", resumeTitle.includes("Lantern"), resumeTitle);

  // ---- Story of the night and the bedtime routine ---------------------------
  const nightHome = await cdp.evaluate(`(() => {
    const section = document.querySelector(".sotw--night");
    if (!section) return null;
    const link = section.querySelector(".sotw__title a");
    return {
      slug: section.getAttribute("data-night-slug") ?? null,
      title: link?.textContent.trim() ?? "",
      href: link?.getAttribute("href") ?? "",
      routineHref: section.querySelector('a[href="/tonight/"]')?.getAttribute("href") ?? null,
    };
  })()`);
  reporter.check(
    "home offers a Story of the night and a link to the routine",
    nightHome &&
      Boolean(nightHome.slug) &&
      nightHome.title.length > 0 &&
      nightHome.href.startsWith("/8-12/") &&
      nightHome.routineHref === "/tonight/",
    JSON.stringify(nightHome),
  );

  await goto(cdp, server.origin, "/tonight/");
  await new Promise((resolve) => setTimeout(resolve, 120));
  const tonight = await cdp.evaluate(`(() => ({
    h1: document.querySelector("h1")?.textContent.trim() ?? "",
    slug: document.querySelector(".night-pick")?.getAttribute("data-night-slug") ?? null,
    href: document.querySelector(".night-pick__title a")?.getAttribute("href") ?? "",
    steps: document.querySelectorAll(".routine__check input").length,
    progress: document.querySelector(".routine__progress")?.textContent.trim() ?? "",
    time: document.querySelector(".routine__time")?.value ?? "",
    countdown: document.querySelector(".routine__count")?.textContent.trim() ?? "",
    calendar: [...document.querySelectorAll(".routine button")].some((button) =>
      button.textContent.includes("Add to calendar"),
    ),
  }))()`);
  reporter.check(
    "the tonight page shows the night story and the routine builder",
    tonight.h1.includes("Tonight") &&
      Boolean(tonight.slug) &&
      tonight.slug === nightHome?.slug &&
      tonight.href.startsWith("/8-12/") &&
      tonight.steps === 5 &&
      tonight.time === "20:30" &&
      /lights out|Past /.test(tonight.countdown) &&
      tonight.calendar,
    JSON.stringify(tonight),
  );

  await cdp.evaluate("[...document.querySelectorAll('.routine__check input')].slice(0, 2).forEach((input) => input.click())");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const routineChecked = await cdp.evaluate(`(() => ({
    progress: document.querySelector(".routine__progress")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:bedtime-routine") ?? "null"),
    reset: [...document.querySelectorAll(".routine button")].some((button) =>
      button.textContent.includes("Reset tonight"),
    ),
  }))()`);
  reporter.check(
    "checking routine steps updates progress and local storage",
    routineChecked.progress === "2 of 5 done tonight" &&
      routineChecked.stored &&
      routineChecked.stored.done.length === 2 &&
      routineChecked.reset,
    JSON.stringify(routineChecked),
  );

  await goto(cdp, server.origin, "/tonight/");
  await new Promise((resolve) => setTimeout(resolve, 120));
  const routineReload = await cdp.evaluate(`(() => ({
    checked: document.querySelectorAll(".routine__check input:checked").length,
    progress: document.querySelector(".routine__progress")?.textContent.trim() ?? "",
  }))()`);
  reporter.check(
    "the routine checklist survives a reload",
    routineReload.checked === 2 && routineReload.progress === "2 of 5 done tonight",
    JSON.stringify(routineReload),
  );

  await cdp.evaluate(`(() => {
    const input = document.querySelector(".routine__time");
    if (!input) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "21:15");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  const routineTime = await cdp.evaluate(`(() => ({
    value: document.querySelector(".routine__time")?.value ?? null,
    stored: localStorage.getItem("wt:bedtime-time"),
  }))()`);
  reporter.check(
    "the bedtime time updates and persists",
    routineTime.value === "21:15" && routineTime.stored === "21:15",
    JSON.stringify(routineTime),
  );

  await cdp.evaluate(`(() => {
    window.__icsBlob = null;
    window.__origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = (blob) => { window.__icsBlob = blob; return "blob:wt-test"; };
    window.__origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {};
  })()`);
  await cdp.evaluate("[...document.querySelectorAll('.routine button')].find((button) => button.textContent.includes('Add to calendar'))?.click()");
  const ics = await cdp.evaluate(`(async () => {
    const blob = window.__icsBlob;
    const text = blob ? await blob.text() : "";
    const lines = text.split("\\r\\n");
    return {
      crlf: text.includes("\\r\\n"),
      excess: lines.filter((line) => new TextEncoder().encode(line).length > 75).length,
      folded: lines.some((line) => line.startsWith(" ")),
      uid: lines.find((line) => line.startsWith("UID:")) ?? null,
      start: lines.some((line) => line.startsWith("DTSTART:")),
      end: lines.some((line) => line.startsWith("DTEND:")),
      summary: lines.some((line) => line.includes("SUMMARY:")),
      description: lines.some((line) => line.includes("DESCRIPTION:")),
      url: lines.some((line) => line.startsWith("URL:")),
    };
  })()`);
  await cdp.evaluate(`(() => {
    URL.createObjectURL = window.__origCreateObjectURL;
    HTMLAnchorElement.prototype.click = window.__origAnchorClick;
  })()`);
  reporter.check(
    "Add to calendar emits a folded iCalendar event",
    ics.crlf &&
      ics.excess === 0 &&
      ics.folded &&
      /^UID:wt-bedtime-\d{4}-\d{2}-\d{2}@wishingtales\.tech$/.test(ics.uid ?? "") &&
      ics.start &&
      ics.end &&
      ics.summary &&
      ics.description &&
      ics.url,
    JSON.stringify(ics),
  );

  await cdp.evaluate("[...document.querySelectorAll('.routine button')].find((button) => button.textContent.includes('Reset tonight'))?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const routineReset = await cdp.evaluate(`(() => ({
    progress: document.querySelector(".routine__progress")?.textContent.trim() ?? "",
    stored: JSON.parse(localStorage.getItem("wt:bedtime-routine") ?? "null"),
  }))()`);
  reporter.check(
    "Reset tonight clears the checklist",
    routineReset.progress === "0 of 5 done tonight" &&
      routineReset.stored &&
      routineReset.stored.done.length === 0,
    JSON.stringify(routineReset),
  );

  // Stale date and invalid time are sanitized on load.
  await cdp.evaluate(`localStorage.setItem("wt:bedtime-routine", JSON.stringify({ date: "2000-01-01", done: ["screens", "pyjamas"] })); localStorage.setItem("wt:bedtime-time", "99:99")`);
  await goto(cdp, server.origin, "/tonight/");
  await new Promise((resolve) => setTimeout(resolve, 120));
  const routineSanitized = await cdp.evaluate(`(() => ({
    checked: document.querySelectorAll(".routine__check input:checked").length,
    progress: document.querySelector(".routine__progress")?.textContent.trim() ?? "",
    time: document.querySelector(".routine__time")?.value ?? null,
  }))()`);
  reporter.check(
    "a stale routine date and invalid time reset to defaults",
    routineSanitized.checked === 0 &&
      routineSanitized.progress === "0 of 5 done tonight" &&
      routineSanitized.time === "20:30",
    JSON.stringify(routineSanitized),
  );

  // The client island picks by the visitor's local date, not the UTC build date.
  const catalogue = await cdp.evaluate(`(async () => {
    const response = await fetch("/night-stories.json");
    const list = await response.json();
    return {
      ok: response.ok,
      count: Array.isArray(list) ? list.length : 0,
      slugs: Array.isArray(list) ? list.map((story) => story.slug) : [],
    };
  })()`);
  reporter.check(
    "the night catalogue carries only the children's stories",
    catalogue.ok && catalogue.count === 3 && !catalogue.slugs.includes("the-last-train-home") && !catalogue.slugs.includes("what-the-fog-brought-in"),
    JSON.stringify(catalogue),
  );
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "Pacific/Pago_Pago" });
  await goto(cdp, server.origin, "/tonight/");
  await new Promise((resolve) => setTimeout(resolve, 450));
  const nightLocal = await cdp.evaluate(`(() => {
    const localDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
    return {
      eyebrow: document.querySelector(".eyebrow")?.textContent.trim() ?? "",
      localDate,
      slug: document.querySelector(".night-pick")?.getAttribute("data-night-slug") ?? null,
    };
  })()`);
  reporter.check(
    "the night pick follows the visitor's local date",
    nightLocal.eyebrow.includes(nightLocal.localDate) && Boolean(nightLocal.slug),
    JSON.stringify(nightLocal),
  );
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "" });
  await cdp.evaluate("localStorage.removeItem('wt:bedtime-routine'); localStorage.removeItem('wt:bedtime-time')");

  // ---- Story of the Night archive + seasonal calendars ----------------------
  await goto(cdp, server.origin, "/tonight/");
  const tonightMore = await cdp.evaluate(
    "[...document.querySelectorAll('.night-links a')].map((link) => link.getAttribute('href'))",
  );
  reporter.check(
    "tonight links to the Story of the Night archive and calendars",
    tonightMore.includes("/tonight/archive/") && tonightMore.includes("/tonight/calendar/"),
    JSON.stringify(tonightMore),
  );

  await goto(cdp, server.origin, "/tonight/archive/");
  const nightArchive = await cdp.evaluate(`(() => {
    const items = [...document.querySelectorAll(".night-list__item")].map((item) => ({
      date: item.querySelector(".night-list__date")?.textContent.trim() ?? "",
      title: item.querySelector(".night-list__title")?.textContent.trim() ?? "",
      href: item.querySelector(".night-list__title a")?.getAttribute("href") ?? "",
    }));
    return {
      h1: document.querySelector("h1")?.textContent.trim() ?? "",
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
      items,
    };
  })()`);
  reporter.check(
    "the archive lists thirty dated nights as static links",
    nightArchive.h1 === "Recent nights" &&
      nightArchive.canonical.includes("/tonight/archive/") &&
      nightArchive.items.length === 30 &&
      new Set(nightArchive.items.map((item) => item.date)).size === 30 &&
      nightArchive.items.every((item) => item.title.length > 0 && /^\/tonight\/\d{4}-\d{2}-\d{2}\/$/.test(item.href)),
    JSON.stringify({ ...nightArchive, items: nightArchive.items.slice(0, 2) }),
  );

  const firstDateHref = nightArchive.items[0]?.href ?? "";
  await goto(cdp, server.origin, firstDateHref);
  const datedNight = await cdp.evaluate(`(() => ({
    h1: document.querySelector("h1")?.textContent.trim() ?? "",
    eyebrow: document.querySelector(".eyebrow")?.textContent.trim() ?? "",
    title: document.querySelector(".night-pick__title")?.textContent.trim() ?? "",
    storyHref: document.querySelector(".night-pick__title a")?.getAttribute("href") ?? "",
    readHref: document.querySelector(".night-pick .btn--ember")?.getAttribute("href") ?? "",
    pager: [...document.querySelectorAll(".night-pager a")].map((link) => link.getAttribute("href")),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
    jsonld: Boolean(document.querySelector('script[type="application/ld+json"]')),
  }))()`);
  reporter.check(
    "a dated night page serves its pick with nearby-night links",
    datedNight.h1 === "Story of the night" &&
      datedNight.eyebrow.includes(nightArchive.items[0]?.date ?? "missing") &&
      datedNight.title.length > 0 &&
      datedNight.storyHref.startsWith("/8-12/") &&
      datedNight.readHref === datedNight.storyHref &&
      datedNight.pager.includes("/tonight/" + nightArchive.items[1]?.href.split("/").filter(Boolean).pop() + "/") &&
      datedNight.canonical.includes(firstDateHref) &&
      datedNight.jsonld,
    JSON.stringify(datedNight),
  );

  await goto(cdp, server.origin, "/tonight/calendar/");
  const calendarIndex = await cdp.evaluate(
    "[...document.querySelectorAll('.night-list__title a')].map((link) => link.getAttribute('href'))",
  );
  reporter.check(
    "the seasonal calendar hub links December and summer nights",
    calendarIndex.includes("/tonight/calendar/december-nights/") &&
      calendarIndex.includes("/tonight/calendar/summer-nights/"),
    JSON.stringify(calendarIndex),
  );

  await goto(cdp, server.origin, "/tonight/calendar/december-nights/");
  const decemberNights = await cdp.evaluate(`(() => {
    const items = [...document.querySelectorAll(".night-list__item")].map((item) => ({
      date: item.querySelector(".night-list__date")?.textContent.trim() ?? "",
      href: item.querySelector(".night-list__title a")?.getAttribute("href") ?? "",
      title: item.querySelector(".night-list__title")?.textContent.trim() ?? "",
    }));
    return { h1: document.querySelector("h1")?.textContent.trim() ?? "", items };
  })()`);
  await goto(cdp, server.origin, "/tonight/calendar/summer-nights/");
  const summerNights = await cdp.evaluate(`(() => {
    const items = [...document.querySelectorAll(".night-list__item")].map((item) => ({
      date: item.querySelector(".night-list__date")?.textContent.trim() ?? "",
      href: item.querySelector(".night-list__title a")?.getAttribute("href") ?? "",
    }));
    return { h1: document.querySelector("h1")?.textContent.trim() ?? "", items };
  })()`);
  reporter.check(
    "seasonal calendars keep their fixed date ranges and children's picks",
    decemberNights.h1 === "December nights" &&
      decemberNights.items.length === 24 &&
      decemberNights.items.every((item) => item.date.includes("December") && item.title.length > 0 && item.href.startsWith("/8-12/")) &&
      summerNights.h1 === "Summer nights" &&
      summerNights.items.length === 14 &&
      new Set(summerNights.items.map((item) => item.date)).size === 14 &&
      summerNights.items.every((item) => /(June|July|August)/.test(item.date) && item.href.startsWith("/8-12/")),
    JSON.stringify({ december: decemberNights.items.slice(0, 2), summer: summerNights.items.slice(0, 2), counts: [decemberNights.items.length, summerNights.items.length] }),
  );

  const nightSitemap = await cdp.evaluate(`(async () => {
    const response = await fetch("/sitemap.xml");
    const text = await response.text();
    return {
      status: response.status,
      archive: text.includes("/tonight/archive/"),
      calendar: text.includes("/tonight/calendar/"),
      december: text.includes("/tonight/calendar/december-nights/"),
      dated: text.includes(${JSON.stringify(firstDateHref)}),
    };
  })()`);
  reporter.check(
    "the sitemap carries the archive, calendars and dated night pages",
    nightSitemap.status === 200 &&
      nightSitemap.archive &&
      nightSitemap.calendar &&
      nightSitemap.december &&
      nightSitemap.dated,
    JSON.stringify(nightSitemap),
  );

  // ---- podcast feed ---------------------------------------------------------
  const podcast = await cdp.evaluate(`(async () => {
    const response = await fetch("/podcast.xml");
    const text = await response.text();
    const items = [...text.matchAll(/<item>[\\s\\S]*?<\\/item>/g)];
    return {
      status: response.status,
      type: response.headers.get("content-type") ?? "",
      rss: text.includes("<rss "),
      itunes: text.includes("xmlns:itunes="),
      items: items.length,
      enclosures: (text.match(/type="audio\\/mpeg"/g) ?? []).length,
      durations: (text.match(/<itunes:duration>\\d{2}:\\d{2}:\\d{2}<\\/itunes:duration>/g) ?? []).length,
      titles: [...text.matchAll(/<item>[\\s\\S]*?<title>([^<]+)<\\/title>/g)].map((match) => match[1]),
      lengths: [...text.matchAll(/<enclosure[^>]*length="(\\d+)"/g)].map((match) => match[1]),
      pubDates: [...text.matchAll(/<pubDate>([^<]+)<\\/pubDate>/g)].map((match) => match[1]),
      artwork: /<itunes:image href="https:\\/\\/[^"]+\\/podcast-cover\\.jpg"/.test(text),
      itemArt: text.split("<item>")[1]?.includes("<itunes:image") ?? false,
      gated:
        text.includes("the-last-train-home") ||
        text.includes("what-the-fog-brought-in"),
      link: Boolean(document.querySelector('link[rel="alternate"][href="/podcast.xml"]')),
    };
  })()`);
  reporter.check(
    "the podcast feed lists narrated kids stories with MP3 enclosures",
    podcast.status === 200 &&
      podcast.type.includes("xml") &&
      podcast.rss &&
      podcast.itunes &&
      podcast.items === 3 &&
      podcast.enclosures === 3 &&
      podcast.durations === 3 &&
      podcast.titles.join("|") === "The Tin Whistle|The First Lantern|The Fisherman and His Wife" &&
      podcast.lengths.join("|") === "640456|720123|560789" &&
      podcast.pubDates[0]?.includes("13 Oct 2026 10:00:00 GMT") &&
      podcast.pubDates[1]?.includes("12 Oct 2026 10:00:00 GMT") &&
      podcast.artwork &&
      !podcast.itemArt &&
      !podcast.gated &&
      podcast.link,
    JSON.stringify(podcast),
  );

  // ---- the menu, and the page it promises ----------------------------------
  // The old menu said "Stories" and meant originals, with the classics somewhere else: the
  // one label that sounded like everything was a subset, which is the confusion the
  // revamp exists to end. These checks keep "All stories" honest — a page that really
  // holds the whole children's library, with the classification on it.
  await goto(cdp, server.origin, "/");
  const menu = await cdp.evaluate(`(() => {
    const links = [...document.querySelectorAll(".nav a")].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute("href") }));
    return { count: links.length, lead: links[0] };
  })()`);
  reporter.check(
    "the menu leads with All stories and it goes to the whole library",
    menu.lead && menu.lead.text === "All stories" && menu.lead.href === "/browse/",
    JSON.stringify(menu.lead),
  );

  await goto(cdp, server.origin, "/browse/");
  const browse = await cdp.evaluate(`(() => {
    const titles = [...document.querySelectorAll(".card__title")].map((el) => el.textContent.trim());
    /*
     * The genre chips, scoped to their own section: /browse/ gained a second chip row for
     * the reading-time shelves (issue #115), and a check that means "every genre chip"
     * has to say which chips it means.
     */
    const chips = [...document.querySelectorAll("#genres .tag")].map((el) => ({ text: el.textContent.trim(), href: el.getAttribute("href") }));
    const timeChips = [...document.querySelectorAll("#reading-time .tag")].map((el) => ({ text: el.textContent.trim(), href: el.getAttribute("href") }));
    const shelves = [...document.querySelectorAll(".shelf-card")].map((el) => el.textContent.replace(/\\s+/g, " ").trim());
    const meta = [...document.querySelectorAll(".card__meta")].map((el) => el.textContent.trim());
    return { h1: document.querySelector("h1")?.textContent.trim() ?? "", titles, chips, timeChips, shelves, meta };
  })()`);

  /*
   * A shelf row must start its cover and its text on the same line. Baseline alignment
   * put the cover's bottom edge on the meta line in some engines and its top at the row in
   * others — the broken row a reader reported on /stories/ (2026-10-19).
   */
  await goto(cdp, server.origin, "/stories/");
  const shelfRow = await cdp.evaluate(`(() => {
    const item = document.querySelector(".entry-list__item");
    if (!item) return null;
    const link = item.querySelector(".entry-list__link");
    const cover = item.querySelector(".entry-list__cover").getBoundingClientRect();
    const meta = item.querySelector(".entry-list__meta").getBoundingClientRect();
    const summary = item.querySelector(".entry-list__summary").getBoundingClientRect();
    return {
      align: getComputedStyle(link).alignItems,
      topOffset: Math.round(meta.top - cover.top),
      bottomOverhang: Math.round(summary.bottom - cover.bottom),
    };
  })()`);
  reporter.check(
    "a shelf row starts its cover and its text on the same line",
    /* The row grows to whichever is taller; only the shared starting line is the contract. */
    shelfRow && shelfRow.align === "start" && Math.abs(shelfRow.topOffset) <= 2,
    JSON.stringify(shelfRow),
  );

  await goto(cdp, server.origin, "/browse/");
  reporter.check("the browse page is titled All stories", browse.h1 === "All stories", browse.h1);
  reporter.check(
    "browse lists every story card, each one once",
    browse.titles.length >= 3 && new Set(browse.titles).size === browse.titles.length,
    browse.titles.length + " cards: " + browse.titles.slice(0, 3).join(", "),
  );
  reporter.check(
    "the cards name a genre (the classification, on the card)",
    browse.meta.length === browse.titles.length && browse.meta.every((line) => /^[A-Z]/.test(line)),
    browse.meta.slice(0, 3).join(" | "),
  );
  /*
   * One chip is enough here, and the real corpus check (verify-build) is what requires both
   * bands: the fixture library is three short stories, so only "short reads" has anything on
   * it. This asserts the mechanism — a chip row that links to the time shelves.
   */
  reporter.check(
    "the reading-time shelves are reachable from the hub",
    browse.timeChips.length >= 1 && browse.timeChips.every((chip) => /^\/reading-time\/[a-z0-9-]+\/$/.test(chip.href)),
    JSON.stringify(browse.timeChips),
  );
  reporter.check(
    "every genre chip carries a count and a real shelf address",
    browse.chips.length > 0 && browse.chips.every((chip) => /\d+\s*stor(?:y|ies)$/.test(chip.text) && /^\/8-12\//.test(chip.href)),
    JSON.stringify(browse.chips.slice(0, 4)),
  );
  reporter.check(
    "the shelves offer age, kind, series and theme",
    ["Stories for 8-12", "Original stories", "Retold classics"].every((label) => browse.shelves.some((shelf) => shelf.includes(label))),
    browse.shelves.length + " shelf cards",
  );
  await new Promise((resolve) => setTimeout(resolve, 180));
  const levelFilter = await cdp.evaluate(`(async () => {
    const fieldset = [...document.querySelectorAll("#wall-filters fieldset")].find((field) =>
      field.querySelector("legend")?.textContent.includes("Reading level"),
    );
    if (!fieldset) return null;
    const chips = [...fieldset.querySelectorAll("button")];
    const cardChips = [...document.querySelectorAll(".card .chip-mini--level")].map((el) => el.textContent.trim());
    const withCount = chips.find((chip) => {
      const match = chip.textContent.match(/(\\d+)\\s+stor/);
      return match && Number(match[1]) > 0;
    });
    const before = location.search;
    withCount?.click();
    await new Promise((resolve) => setTimeout(resolve, 180));
    const after = location.search;
    const status = document.querySelector(".wall__status p")?.textContent ?? "";
    const activeVisible = [...document.querySelectorAll(".card:not(.card--offpage)")].length;
    const count = Number(withCount?.textContent.match(/(\\d+)\\s+stor/)?.[1] ?? -1);
    const pressed = withCount?.getAttribute("aria-pressed") === "true";
    withCount?.click();
    await new Promise((resolve) => setTimeout(resolve, 180));
    return {
      legend: fieldset.querySelector("legend")?.textContent.trim() ?? "",
      hint: fieldset.querySelector(".wall__hint")?.textContent ?? "",
      chips: chips.map((chip) => chip.textContent.replace(/\\s+/g, " ").trim()),
      cardChips,
      before, after, pressed, status, activeVisible, count,
      cleared: location.search,
      unpressed: withCount?.getAttribute("aria-pressed") === "false",
    };
  })()`);
  reporter.check(
    "browse offers a reading-level estimate filter that narrows and clears",
    levelFilter !== null &&
      levelFilter.legend === "Reading level (estimate)" &&
      levelFilter.hint.includes("not an official") &&
      levelFilter.chips.length === 3 &&
      levelFilter.cardChips.length === browse.titles.length &&
      levelFilter.cardChips.every((label) => /^(Gentle start|Steady reader|Confident reader)$/.test(label)) &&
      levelFilter.after.includes("level=") &&
      levelFilter.pressed === true &&
      levelFilter.activeVisible > 0 &&
      levelFilter.status.startsWith(String(levelFilter.count) + " stor") &&
      levelFilter.cleared === levelFilter.before &&
      levelFilter.unpressed === true,
    JSON.stringify(levelFilter),
  );

  // ---- contrast in every reader theme --------------------------------------
  // Sanity check first: if the colour probe were broken (canvas refusing an
  // OKLCH value) every ratio would come back near 1:1 and the rest would be noise.
  const lightStoryText = await checkContrast("light", STORY, [STORY_TARGETS[0]], "probe sanity");
  reporter.check(
    "colour probe resolves OKLCH to a plausible ratio",
    lightStoryText[0].ratio > 8,
    lightStoryText[0].ratio + ":1 for near-black on cream",
  );

  const ratios = [];
  for (const theme of ["light", "sepia", "dark"]) {
    ratios.push(...(await checkContrast(theme, STORY, STORY_TARGETS.slice(1), "story page")));
    ratios.push(...(await checkContrast(theme, "/", HOME_TARGETS, "home page")));
    ratios.push(...(await checkContrast(theme, "/browse/", BROWSE_TARGETS, "browse page")));
    ratios.push(...(await checkContrast(theme, "/tonight/", TONIGHT_TARGETS, "tonight page")));
    // The shelf row is the list a parent scans: its meta line is the one that measured
    // 4.97:1 before the audit, so it is measured on its own page as well as at home.
    ratios.push(
      ...(await checkContrast(
        theme,
        "/stories/",
        [
          { selector: ".entry-list__meta", label: "shelf row meta", min: 4.5 },
          { selector: ".entry-list__title", label: "shelf row title", min: 4.5 },
          { selector: ".entry-list__summary", label: "shelf row summary", min: 4.5 },
        ],
        "shelf list",
      )),
    );
  }

  // ---- phone widths --------------------------------------------------------
  for (const width of [320, 375, 414, 768]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 2, mobile: width < 768 });
    // The shelf page is in this list because a shelf's intro and facts line are the newest
    // wide things on it: a long paragraph above a list is where a phone starts to scroll
    // sideways (issue #111).
    for (const url of ["/", STORY, "/stories/", "/classics/", "/browse/", "/8-12/adventure/", "/tonight/"]) {
      await goto(cdp, server.origin, url);
      const overflow = await cdp.evaluate(`(() => {
        const vw = document.documentElement.clientWidth;
        const wide = [...document.querySelectorAll("body *")].filter((el) => {
          if (el.classList.contains("skip-link")) return false;
          const rect = el.getBoundingClientRect();
          return (rect.width > 0 || rect.height > 0) && (rect.right > vw + 1 || rect.left < -1);
        });
        return { vw, scrollWidth: document.documentElement.scrollWidth, offenders: wide.slice(0, 3).map((el) => el.tagName + "." + (el.className || "").toString().slice(0, 30)) };
      })()`);
      reporter.check(
        `no horizontal overflow at ${width}px — ${url}`,
        overflow.scrollWidth <= overflow.vw && overflow.offenders.length === 0,
        overflow.offenders.length ? JSON.stringify(overflow) : "",
      );
    }
  }

  // Regression: real titles are longer than the fixture's; a nowrap CTA must not
  // widen a phone grid track and clip the whole hero/shelf column (found on live home).
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 900, deviceScaleFactor: 2, mobile: true });
  await goto(cdp, server.origin, "/");
  const heroAlignment = await cdp.evaluate(`(() => {
    const hero = document.querySelector(".hero-band__summary")?.getBoundingClientRect();
    const section = document.querySelector(".section__title")?.getBoundingClientRect();
    return hero && section ? { heroLeft: Math.round(hero.left), sectionLeft: Math.round(section.left) } : null;
  })()`);
  reporter.check(
    "the home hero aligns with the sections below on a phone",
    heroAlignment !== null && Math.abs(heroAlignment.heroLeft - heroAlignment.sectionLeft) <= 1,
    JSON.stringify(heroAlignment),
  );
  for (const [url, selector] of [
    ["/", ".hero-band .btn--ember"],
    ["/", ".sotw .btn"],
    ["/tonight/", ".night-pick .btn--ember"],
  ]) {
    await goto(cdp, server.origin, url);
    const longCta = await cdp.evaluate(`(async () => {
      const button = document.querySelector(${JSON.stringify(selector)});
      if (!button) return { missing: true };
      button.textContent = "Read “The Cartographer’s Compass Points Home at the Edge of the Long Valley” (12 min)";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const section = button.closest("section");
      const rect = button.getBoundingClientRect();
      const summary = section?.querySelector(".hero-band__summary, .sotw__summary, .night-pick__summary")?.getBoundingClientRect();
      return {
        vw: window.innerWidth,
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        summaryRight: summary ? Math.round(summary.right) : null,
      };
    })()`);
    reporter.check(
      `a long title wraps inside the 320px layout — ${url} ${selector}`,
      longCta.missing !== true &&
        longCta.left >= 0 &&
        longCta.right <= longCta.vw &&
        (longCta.summaryRight === null || longCta.summaryRight <= longCta.vw),
      JSON.stringify(longCta),
    );
  }

  // Regression: the hero band runs edge to edge on desktop while its copy stays on
  // the page grid, and the compact story covers keep their 2:3 box instead of
  // stretching to the 512x768 image attribute (found on live home and /tonight/).
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, "/");
  const desktopHome = await cdp.evaluate(`(() => {
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
    const band = rect(".hero-band");
    const summary = rect(".hero-band__summary");
    const heroCover = rect(".hero-band__cover");
    const sectionTitle = rect(".section__title");
    const card = rect(".sotw");
    const cards = [...document.querySelectorAll(".sotw")].map((node) => {
      const box = node.getBoundingClientRect();
      const copy = node.querySelector(".sotw__copy")?.getBoundingClientRect();
      const cover = node.querySelector(".sotw__cover img")?.getBoundingClientRect();
      return {
        height: Math.round(box.height),
        copyInside: Boolean(copy && copy.top >= box.top && copy.bottom <= box.bottom),
        cover: cover
          ? { width: Math.round(cover.width), height: Math.round(cover.height), ratio: +(cover.height / cover.width).toFixed(2) }
          : null,
      };
    });
    return {
      vw: window.innerWidth,
      band: band ? { left: Math.round(band.left), right: Math.round(band.right) } : null,
      summaryLeft: summary ? Math.round(summary.left) : null,
      sectionLeft: sectionTitle ? Math.round(sectionTitle.left) : null,
      heroCoverRight: heroCover ? Math.round(heroCover.right) : null,
      cardRight: card ? Math.round(card.right) : null,
      cards,
    };
  })()`);
  reporter.check(
    "the desktop hero band runs edge to edge and aligns with the shelves",
    desktopHome.band !== null &&
      desktopHome.band.left === 0 &&
      desktopHome.band.right === desktopHome.vw &&
      desktopHome.summaryLeft !== null &&
      desktopHome.summaryLeft === desktopHome.sectionLeft &&
      desktopHome.heroCoverRight === desktopHome.cardRight,
    JSON.stringify(desktopHome),
  );
  reporter.check(
    "the compact story covers keep their 2:3 shape on desktop",
    desktopHome.cards.length > 0 &&
      desktopHome.cards.every(
        (card) =>
          card.copyInside &&
          card.height < 500 &&
          card.cover !== null &&
          card.cover.height <= 340 &&
          Math.abs(card.cover.ratio - 1.5) <= 0.05,
      ),
    JSON.stringify(desktopHome.cards),
  );

  await goto(cdp, server.origin, "/tonight/");
  const desktopTonight = await cdp.evaluate(`(() => {
    const pick = document.querySelector(".night-pick");
    const box = pick?.getBoundingClientRect();
    const copy = pick?.children[1]?.getBoundingClientRect();
    const cover = pick?.querySelector(".night-pick__cover img")?.getBoundingClientRect();
    return {
      height: box ? Math.round(box.height) : null,
      copyInside: Boolean(box && copy && copy.top >= box.top && copy.bottom <= box.bottom),
      cover: cover
        ? { width: Math.round(cover.width), height: Math.round(cover.height), ratio: +(cover.height / cover.width).toFixed(2) }
        : null,
    };
  })()`);
  reporter.check(
    "tonight's pick keeps the cover at its 2:3 height on desktop",
    desktopTonight.height !== null &&
      desktopTonight.height < 500 &&
      desktopTonight.copyInside &&
      desktopTonight.cover !== null &&
      desktopTonight.cover.height <= 340 &&
      Math.abs(desktopTonight.cover.ratio - 1.5) <= 0.05,
    JSON.stringify(desktopTonight),
  );

  // ---- touch targets and the shelf row's own words --------------------------
  /*
   * A finger needs 44px. The header grows its hit area with a pseudo-element so the bar does
   * not move; the chips and the pager grow for real on a phone. Measured by hit-testing, not
   * by reading boxes: the point of a hit area is that a tap lands on the control.
   */
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 2, mobile: true });
  await goto(cdp, server.origin, "/browse/");
  /*
   * Scroll each control into view before hit-testing: the first version measured a chip
   * 1006px down a 900px viewport, so elementFromPoint returned null and the check failed
   * for the wrong reason.
   */
  /* A previous run may have left read-aloud mode on, which hides the header by design. */
  await cdp.evaluate('localStorage.removeItem("wt:mode")');
  await goto(cdp, server.origin, "/browse/");
  const taps = await cdp.evaluate(`(() => {
    /* The first match with a box: the header also renders collapsed panel links, which have
     * none, and a check that measures one of those reports h=0 for nothing. */
    const visible = (selector) => [...document.querySelectorAll(selector)].find((node) => node.getBoundingClientRect().height > 0);
    /*
     * Each control is asserted by the mechanism it uses. The header grows an invisible hit
     * area (its box stays 31px), so it is hit-tested; the chips and the pager grow for real,
     * so their box must measure 44px. Hit-testing a chip failed on CI once — a point 21px
     * from the centre landed on whatever the runner painted over it — and a check that
     * breaks on paint order is a check nobody can trust.
     */
    const reach = (selector, label) => {
      const el = visible(selector);
      if (!el) return { label, present: false };
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2);
      const y = Math.round(r.top + r.height / 2);
      const hits = (dy) => {
        const hit = document.elementFromPoint(x, y + dy);
        return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
      };
      return { label, present: true, box: Math.round(r.height), ok: hits(-21) && hits(21) };
    };
    const measure = (selector, label) => {
      const el = visible(selector);
      if (!el) return { label, present: false };
      const h = el.getBoundingClientRect().height;
      return { label, present: true, box: Math.round(h), ok: h >= 44 };
    };
    const probes = [reach(".nav a", "nav link"), reach(".wordmark", "wordmark"), measure(".tag", "chip"), measure(".pager__page", "pager page")];
    return { probes, where: location.pathname, navCount: document.querySelectorAll(".nav a").length, header: !!document.querySelector("header") };
  })()`);
  reporter.check(
    "every header control reaches 44px to a tap and every chip measures 44px",
    /* The fixture has one page of stories, so the pager is legitimately absent there. */
    taps.header && taps.navCount > 0 && taps.probes.every((tap) => !tap.present || tap.ok),
    JSON.stringify(taps),
  );

  /*
   * Read-aloud mode is a story-page mode. It used to hide the header and footer on every
   * page, and the preference persists, so one try took the navigation away for good.
   */
  await cdp.evaluate('localStorage.setItem("wt:mode", "read-aloud")');
  await goto(cdp, server.origin, "/browse/");
  const modeOnBrowse = await cdp.evaluate(`(() => ({
    applied: document.documentElement.getAttribute("data-mode"),
    headerHeight: Math.round((document.querySelector("header")?.getBoundingClientRect().height ?? 0)),
  }))()`);
  await goto(cdp, server.origin, STORY);
  const modeOnStory = await cdp.evaluate(`(() => ({
    headerHeight: Math.round((document.querySelector("header")?.getBoundingClientRect().height ?? 0)),
  }))()`);
  await cdp.evaluate('localStorage.removeItem("wt:mode")');
  reporter.check(
    "read-aloud mode hides the chrome on a story page and leaves it elsewhere",
    modeOnBrowse.applied === "read-aloud" && modeOnBrowse.headerHeight > 0 && modeOnStory.headerHeight === 0,
    JSON.stringify({ modeOnBrowse, modeOnStory }),
  );

  await goto(cdp, server.origin, "/stories/");
  const rowMeta = await cdp.evaluate('document.querySelector(".entry-list__meta")?.textContent.trim() ?? ""');
  reporter.check(
    "a shelf row names the age and the reading time, not the publish date",
    /^Ages \S+ · \d+ min read$/.test(rowMeta) && !/\b20\d\d\b/.test(rowMeta),
    rowMeta,
  );

  /*
   * The shelf list uses the width it has. One column of rows left 372px of empty gutter at
   * 1280px; the two-column grid measured before it shipped removed the gutter, doubled the
   * rows above the fold and halved the scroll (UI audit, finding 6). Narrower desktops keep
   * one column, and this asserts both so neither can drift.
   */
  const listShape = async () =>
    cdp.evaluate(`(() => {
      const list = document.querySelector(".entry-list");
      const items = [...list.querySelectorAll(".entry-list__item")];
      const first = items[0].getBoundingClientRect();
      const summary = items[0].querySelector(".entry-list__summary").getBoundingClientRect();
      return {
        columns: getComputedStyle(list).gridTemplateColumns.split(" ").length,
        gutter: Math.round(first.right - summary.right),
        above: items.filter((item) => item.getBoundingClientRect().top < window.innerHeight).length,
      };
    })()`);

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, "/stories/");
  const wide = await listShape();
  reporter.check(
    "the shelf list uses the width it has instead of leaving a third of it empty",
    /* Columns and gutter are the contract; how many rows fit depends on the corpus, so the
       count is reported but not asserted (the fixture's rows are taller than the real ones). */
    wide.columns === 2 && wide.gutter <= 40,
    JSON.stringify(wide),
  );

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, "/stories/");
  const narrow = await listShape();
  reporter.check(
    "a narrower desktop still gets one column of rows",
    narrow.columns === 1,
    JSON.stringify(narrow),
  );

  /*
   * A text-only row (series, authors, reading time) fills its column too: the 11rem meta
   * gutter that suits a full-width row left the title 256px in a 456px column.
   */
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, "/series/");
  const textRow = await cdp.evaluate(`(() => {
    const first = document.querySelector(".entry-list__item");
    if (!first) return null;
    const row = first.getBoundingClientRect();
    const summaryEl = first.querySelector(".entry-list__summary");
    const summary = summaryEl.getBoundingClientRect();
    const fontSize = parseFloat(getComputedStyle(summaryEl).fontSize);
    return {
      ratio: Number((summary.width / row.width).toFixed(2)),
      charsPerLine: Math.round(summary.width / (fontSize * 0.5)),
    };
  })()`);
  reporter.check(
    "a text-only row uses its column instead of an empty meta gutter",
    textRow === null || (textRow.ratio > 0.8 && textRow.charsPerLine >= 55),
    JSON.stringify(textRow),
  );

  /*
   * The keyboard focus ring, measured with a real Tab: focus() in script does not set
   * :focus-visible, and an outline read that way says "3px none" whether or not a ring
   * exists. WCAG 2.4.11 wants 3:1 for the focused control’s indicator.
   */
  for (const scheme of ["dark", "light"]) {
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    await goto(cdp, server.origin, "/stories/");
    for (let step = 0; step < 4; step += 1) {
      await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", windowsVirtualKeyCode: 9, key: "Tab", code: "Tab" });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", windowsVirtualKeyCode: 9, key: "Tab", code: "Tab" });
    }
    const ring = await cdp.evaluate(`(() => {
      const el = document.activeElement;
      if (!el) return null;
      const cs = getComputedStyle(el);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const rgb = (color) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      let node = el.parentElement;
      let bg = getComputedStyle(document.body).backgroundColor;
      while (node) { const c = getComputedStyle(node).backgroundColor; if (c && c !== "rgba(0, 0, 0, 0)") { bg = c; break; } node = node.parentElement; }
      const a = lum(rgb(cs.outlineColor));
      const b = lum(rgb(bg));
      return {
        focusVisible: el.matches(":focus-visible"),
        style: cs.outlineStyle,
        width: parseFloat(cs.outlineWidth),
        contrast: Number(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2)),
      };
    })()`);
    reporter.check(
      scheme + ": the keyboard focus ring is visible and clears 3:1",
      ring !== null && ring.focusVisible && ring.style === "solid" && ring.width >= 2 && ring.contrast >= 3,
      JSON.stringify(ring),
    );
  }
  // ---- the menu's baseline, and where a fragment link lands -----------------
  /*
   * Two alignment defects shipped in the first pass: plain nav links were stretched to the
   * panel groups' 44px line, so their text sat six pixels above the group labels; and a
   * fragment link landed its target under the sticky header. Both are invisible to a
   * build-only gate and obvious in a screenshot, so they are measured here.
   */
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, "/");
  const navBaseline = await cdp.evaluate(
    "(() => {" +
      "const tops = [...document.querySelectorAll('.nav > *')].map((el) => {" +
      "const range = document.createRange();" +
      "range.selectNodeContents(el.querySelector('a') || el);" +
      "return Math.round(range.getBoundingClientRect().top);" +
      "});" +
      "return { tops, spread: Math.max(...tops) - Math.min(...tops) };" +
      "})()"
  );
  reporter.check(
    "every menu item shares one baseline, panels and plain links alike",
    /* >= 4, not 5: issue #208 merged the Genres and Series panels into one Browse
       panel, so the menu is four items wide now. The contract this check guards —
       every item the menu has, panel or plain link, on one baseline — is unchanged. */
    navBaseline.tops.length >= 4 && navBaseline.spread <= 1,
    JSON.stringify(navBaseline.tops),
  );

  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await goto(cdp, server.origin, "/browse/#genres", { settle: 800 });
  const fragment = await cdp.evaluate(
    "(() => {" +
      "const header = document.querySelector('.header').getBoundingClientRect();" +
      "const target = document.getElementById('genres').getBoundingClientRect();" +
      "return { headerH: Math.round(header.height), gap: Math.round(target.top - header.bottom) };" +
      "})()"
  );
  reporter.check(
    "a genre link lands the shelf below the sticky header, not under it",
    fragment.gap >= 0 && fragment.gap <= 24,
    JSON.stringify(fragment),
  );

  // ---- highlights, notes and bookmarks --------------------------------------
  await goto(cdp, server.origin, STORY);
  await cdp.evaluate("localStorage.removeItem('wt:annotations')");
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await cdp.evaluate(`(() => {
    const block = document.querySelector("[data-story-prose] [data-block='0']");
    if (!block) return;
    window.scrollTo({ top: window.scrollY + block.getBoundingClientRect().top - 180, left: 0, behavior: "instant" });
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 200));

  const selectPassage = (block, needle) =>
    cdp.evaluate(`(async () => {
      const prose = document.querySelector("[data-story-prose]");
      const block = prose.querySelector('[data-block="${block}"]');
      if (!block) return { error: "block missing" };
      const text = block.textContent ?? "";
      const start = text.indexOf(${JSON.stringify(needle)});
      if (start < 0) return { error: "needle missing" };
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let node;
      let offset = 0;
      let target = null;
      let targetStart = 0;
      while ((node = walker.nextNode())) {
        const length = node.nodeValue?.length ?? 0;
        if (start >= offset && start < offset + length) {
          target = node;
          targetStart = start - offset;
          break;
        }
        offset += length;
      }
      if (!target) return { error: "text node missing" };
      const range = document.createRange();
      range.setStart(target, targetStart);
      range.setEnd(target, targetStart + ${needle.length});
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
      await new Promise((resolve) => setTimeout(resolve, 260));
      const bar = document.querySelector(".selection-bar");
      return {
        bar: Boolean(bar),
        role: bar?.getAttribute("role") ?? "",
        ariaLabel: bar?.getAttribute("aria-label") ?? "",
        buttons: bar ? [...bar.querySelectorAll("button")].map((button) => button.textContent.trim()) : [],
      };
    })()`);

  const firstSelection = await selectPassage(0, "lamp");
  reporter.check(
    "selecting story text opens the annotation toolbar",
    firstSelection.bar === true &&
      firstSelection.role === "group" &&
      firstSelection.ariaLabel === "Passage actions" &&
      ["Highlight", "Add note", "Bookmark", "Share"].every((label) => firstSelection.buttons.includes(label)),
    JSON.stringify(firstSelection),
  );
  const toolbarLayout = await cdp.evaluate(`(() => {
    const bar = document.querySelector(".selection-bar");
    const header = document.querySelector(".header");
    if (!bar || !header) return null;
    const rect = bar.getBoundingClientRect();
    return {
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      height: Math.round(rect.height),
      vw: window.innerWidth,
      vh: window.innerHeight,
      headerBottom: Math.round(header.getBoundingClientRect().bottom),
      buttons: bar.querySelectorAll("button").length,
    };
  })()`);
  reporter.check(
    "the selection toolbar stays in one row, inside the phone and below the header",
    toolbarLayout !== null &&
      toolbarLayout.left >= 0 &&
      toolbarLayout.right <= toolbarLayout.vw &&
      toolbarLayout.top >= toolbarLayout.headerBottom &&
      toolbarLayout.bottom <= toolbarLayout.vh &&
      toolbarLayout.height < 70 &&
      toolbarLayout.buttons === 4,
    JSON.stringify(toolbarLayout),
  );

  await cdp.evaluate("[...document.querySelectorAll('.selection-bar button')].find((b) => b.textContent.trim() === 'Highlight').click()");
  await new Promise((resolve) => setTimeout(resolve, 180));
  const afterHighlight = await cdp.evaluate(`(() => {
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      count: stored.length,
      kind: stored[0]?.kind,
      quote: stored[0]?.quote,
      block: stored[0]?.block,
      marks: [...document.querySelectorAll(".prose mark.annotation-mark")].map((mark) => mark.textContent),
      panelOpen: document.querySelector("details.annotations")?.open,
      panelCount: document.querySelector(".annotations__count")?.textContent,
      toolbar: Boolean(document.querySelector(".selection-bar")),
    };
  })()`);
  reporter.check(
    "highlighting a passage stores it locally and marks the prose",
    afterHighlight.count === 1 &&
      afterHighlight.kind === "highlight" &&
      afterHighlight.quote === "lamp" &&
      afterHighlight.block === 0 &&
      afterHighlight.marks.length === 1 &&
      afterHighlight.marks[0] === "lamp" &&
      afterHighlight.panelOpen === true &&
      afterHighlight.panelCount === "1" &&
      afterHighlight.toolbar === false,
    JSON.stringify(afterHighlight),
  );

  const secondSelection = await selectPassage(1, "Nell counted the waves");
  await cdp.evaluate("[...document.querySelectorAll('.selection-bar button')].find((b) => b.textContent.trim() === 'Add note').click()");
  await new Promise((resolve) => setTimeout(resolve, 120));
  const emptyNote = await cdp.evaluate(`(async () => {
    const save = [...document.querySelectorAll(".selection-bar button")].find((button) => button.textContent.trim() === "Save note");
    save?.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const textarea = document.querySelector("#selection-note");
    return {
      error: document.querySelector("#selection-note-error")?.textContent ?? "",
      invalid: textarea?.getAttribute("aria-invalid") ?? "",
      describedby: textarea?.getAttribute("aria-describedby") ?? "",
      role: document.querySelector(".selection-bar")?.getAttribute("role") ?? "",
      formLabel: document.querySelector(".selection-bar__note")?.getAttribute("aria-label") ?? "",
    };
  })()`);
  reporter.check(
    "an empty note shows an associated error before saving",
    emptyNote.error.includes("Write a note") &&
      emptyNote.invalid === "true" &&
      emptyNote.describedby === "selection-note-error" &&
      emptyNote.role === "group" &&
      emptyNote.formLabel.includes("Add a note"),
    JSON.stringify(emptyNote),
  );
  const noteForm = await cdp.evaluate(`(async () => {
    const textarea = document.querySelector("#selection-note");
    if (!textarea) return { textarea: false };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(textarea, "Nell is brave.");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    const bar = document.querySelector(".selection-bar")?.getBoundingClientRect();
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    textarea.dispatchEvent(down);
    return {
      textarea: true,
      focused: document.activeElement === textarea,
      value: textarea.value,
      errorCleared: !document.querySelector("#selection-note-error") && textarea.getAttribute("aria-invalid") === null,
      textareaMouseAllowed: down.defaultPrevented === false,
      sheet: Boolean(document.querySelector(".selection-bar--note")),
      insideViewport: bar ? bar.left >= 0 && bar.right <= window.innerWidth && bar.bottom <= window.innerHeight + 1 : false,
      label: document.querySelector(".selection-bar__label")?.textContent?.trim() ?? "",
    };
  })()`);
  await cdp.evaluate("[...document.querySelectorAll('.selection-bar button')].find((b) => b.textContent.trim() === 'Save note').click()");
  await new Promise((resolve) => setTimeout(resolve, 180));
  const afterNote = await cdp.evaluate(`(() => {
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      count: stored.length,
      kind: stored[1]?.kind,
      quote: stored[1]?.quote,
      note: stored[1]?.note,
      marked: [...document.querySelectorAll(".prose mark.annotation-mark")].map((mark) => ({ text: mark.textContent, note: mark.classList.contains("annotation-mark--note") })),
      panelText: document.querySelector(".annotations")?.textContent ?? "",
    };
  })()`);
  reporter.check(
    "adding a note saves the quote, note text and note styling",
    secondSelection.bar === true &&
      noteForm.textarea === true &&
      noteForm.focused === true &&
      noteForm.errorCleared === true &&
      noteForm.textareaMouseAllowed === true &&
      noteForm.sheet === true &&
      noteForm.insideViewport === true &&
      noteForm.label === "Note" &&
      afterNote.count === 2 &&
      afterNote.kind === "note" &&
      afterNote.quote === "Nell counted the waves" &&
      afterNote.note === "Nell is brave." &&
      afterNote.marked.some((mark) => mark.text === "Nell counted the waves" && mark.note) &&
      afterNote.panelText.includes("Nell is brave."),
    JSON.stringify({ secondSelection, noteForm, afterNote }),
  );

  const bookmarkSelection = await selectPassage(4, "she went");
  await cdp.evaluate("[...document.querySelectorAll('.selection-bar button')].find((b) => b.textContent.trim() === 'Bookmark').click()");
  await new Promise((resolve) => setTimeout(resolve, 180));
  const afterBookmark = await cdp.evaluate(`(() => {
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      count: stored.length,
      kind: stored[2]?.kind,
      quote: stored[2]?.quote,
      markedBlock: document.querySelector('[data-block="4"]')?.classList.contains("annotation-bookmark"),
      panelCount: document.querySelector(".annotations__count")?.textContent,
    };
  })()`);
  reporter.check(
    "bookmarking a passage stores it and marks its paragraph",
    bookmarkSelection.bar === true &&
      afterBookmark.count === 3 &&
      afterBookmark.kind === "bookmark" &&
      afterBookmark.quote === "she went" &&
      afterBookmark.markedBlock === true &&
      afterBookmark.panelCount === "3",
    JSON.stringify({ bookmarkSelection, afterBookmark }),
  );

  const overlapSelection = await selectPassage(0, "lamp");
  await cdp.evaluate("[...document.querySelectorAll('.selection-bar button')].find((b) => b.textContent.trim() === 'Highlight').click()");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const overlap = await cdp.evaluate(`(() => ({
    count: JSON.parse(localStorage.getItem("wt:annotations") ?? "[]").length,
    error: document.querySelector(".selection-bar__error")?.textContent ?? "",
  }))()`);
  await cdp.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const overlapDismissed = await cdp.evaluate("!document.querySelector('.selection-bar')");
  reporter.check(
    "overlapping highlights are rejected with a clear message",
    overlapSelection.bar === true && overlap.count === 3 && overlap.error.includes("already highlighted") && overlapDismissed,
    JSON.stringify({ ...overlap, overlapDismissed }),
  );

  await cdp.evaluate("[...document.querySelectorAll('.annotations__item button')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith('Add note to: lamp')).click()");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const editFocus = await cdp.evaluate("document.activeElement?.matches('.annotations__edit textarea') === true");
  await cdp.evaluate(`(() => {
    const textarea = document.querySelector(".annotations__edit textarea");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(textarea, "A lamp in the dark.");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  await cdp.evaluate("document.querySelector('.annotations__edit button[type=\"submit\"]').click()");
  await new Promise((resolve) => setTimeout(resolve, 160));
  const afterEdit = await cdp.evaluate(`(() => {
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      note: stored[0]?.note,
      kind: stored[0]?.kind,
      noteStyled: [...document.querySelectorAll(".prose mark.annotation-mark--note")].some((mark) => mark.textContent === "lamp"),
      panelText: document.querySelector(".annotations")?.textContent ?? "",
      focusReturned: document.activeElement?.matches("[data-note-action]") === true,
    };
  })()`);
  reporter.check(
    "a highlight can be given a note from the annotation panel",
    editFocus === true &&
      afterEdit.note === "A lamp in the dark." &&
      afterEdit.kind === "highlight" &&
      afterEdit.noteStyled === true &&
      afterEdit.panelText.includes("A lamp in the dark.") &&
      afterEdit.focusReturned === true,
    JSON.stringify({ ...afterEdit, editFocus }),
  );

  await cdp.evaluate(`(() => {
    window.__annotationExports = { blobs: [], downloads: [] };
    URL.createObjectURL = (blob) => {
      window.__annotationExports.blobs.push(blob);
      return "blob:captured-" + window.__annotationExports.blobs.length;
    };
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = function () {
      window.__annotationExports.downloads.push({ name: this.download, href: this.href });
    };
  })()`);
  const exported = await cdp.evaluate(`(async () => {
    const buttons = [...document.querySelectorAll(".annotations__export button")];
    buttons.find((button) => button.textContent.includes("JSON")).click();
    buttons.find((button) => button.textContent.includes("Markdown")).click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const blobs = window.__annotationExports.blobs;
    return {
      downloads: window.__annotationExports.downloads,
      json: blobs[0] ? await blobs[0].text() : "",
      markdown: blobs[1] ? await blobs[1].text() : "",
    };
  })()`);
  const exportedJson = JSON.parse(exported.json || "null");
  reporter.check(
    "annotations export as Markdown and JSON",
    exportedJson?.version === 1 &&
      exportedJson.story?.slug === "the-first-lantern" &&
      exportedJson.annotations?.length === 3 &&
      exportedJson.annotations.some((item) => item.quote === "Nell counted the waves" && item.note === "Nell is brave.") &&
      exportedJson.annotations.some((item) => item.quote === "lamp" && item.note === "A lamp in the dark.") &&
      exportedJson.annotations.some((item) => item.kind === "bookmark") &&
      exported.markdown.includes("> Nell counted the waves") &&
      exported.markdown.includes("Nell is brave.") &&
      exported.markdown.includes("> lamp") &&
      exported.markdown.includes("A lamp in the dark.") &&
      exported.markdown.includes("Bookmark") &&
      exported.markdown.includes(STORY) &&
      exported.downloads.some((download) => download.name === "the-first-lantern-annotations.json") &&
      exported.downloads.some((download) => download.name === "the-first-lantern-annotations.md"),
    JSON.stringify({ downloads: exported.downloads, jsonHead: exported.json.slice(0, 260), markdownHead: exported.markdown.slice(0, 260) }),
  );

  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const annotationsRestored = await cdp.evaluate(`(() => ({
    count: JSON.parse(localStorage.getItem("wt:annotations") ?? "[]").length,
    panelOpen: document.querySelector("details.annotations")?.open,
    panelCount: document.querySelector(".annotations__count")?.textContent,
    marks: [...document.querySelectorAll(".prose mark.annotation-mark")].map((mark) => mark.textContent),
    noteStyled: [...document.querySelectorAll(".prose mark.annotation-mark--note")].some((mark) => mark.textContent === "lamp"),
    bookmark: document.querySelector('[data-block="4"]')?.classList.contains("annotation-bookmark"),
  }))()`);
  reporter.check(
    "saved annotations reapply after a reload",
    annotationsRestored.count === 3 &&
      annotationsRestored.panelOpen === true &&
      annotationsRestored.panelCount === "3" &&
      annotationsRestored.marks.includes("lamp") &&
      annotationsRestored.marks.includes("Nell counted the waves") &&
      annotationsRestored.noteStyled === true &&
      annotationsRestored.bookmark === true,
    JSON.stringify(annotationsRestored),
  );

  const noteGuard = await cdp.evaluate(`(async () => {
    const item = [...document.querySelectorAll(".annotations__item")].find((el) => el.textContent.includes("Nell is brave."));
    const editButton = item?.querySelector("[data-note-action]");
    editButton?.click();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const textarea = item?.querySelector("textarea");
    if (!textarea) return { textarea: false };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(textarea, "");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    item.querySelector('button[type="submit"]')?.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      textarea: true,
      error: item.querySelector('[role="alert"]')?.textContent ?? "",
      invalid: item.querySelector("textarea")?.getAttribute("aria-invalid") ?? "",
      describedby: item.querySelector("textarea")?.getAttribute("aria-describedby") ?? "",
      kept: stored.find((annotation) => annotation.quote === "Nell counted the waves")?.note,
      stillEditing: Boolean(item.querySelector("textarea")),
    };
  })()`);
  await cdp.evaluate(`(() => {
    const item = [...document.querySelectorAll(".annotations__item")].find((el) => el.textContent.includes("Nell is brave."));
    item?.querySelector(".annotations__edit button[type='button']")?.click();
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 80));
  reporter.check(
    "a note cannot be saved empty",
    noteGuard.textarea === true &&
      noteGuard.error.includes("Write a note") &&
      noteGuard.invalid === "true" &&
      noteGuard.describedby.startsWith("annotation-note-error-") &&
      noteGuard.kept === "Nell is brave." &&
      noteGuard.stillEditing === true,
    JSON.stringify(noteGuard),
  );

  const annotationRecovery = await cdp.evaluate(`(async () => {
    const block = document.querySelector('[data-story-prose] [data-block="0"]');
    if (block?.firstChild) block.firstChild.nodeValue = "Before lamp " + block.firstChild.nodeValue;
    window.dispatchEvent(new Event("wt:annotations-changed"));
    await new Promise((resolve) => setTimeout(resolve, 140));
    const recovered = [...document.querySelectorAll(".prose mark.annotation-mark")].some((mark) => mark.textContent === "lamp");
    const orphanBlock = document.querySelector('[data-story-prose] [data-block="1"]');
    if (orphanBlock) orphanBlock.textContent = "This paragraph changed.";
    window.dispatchEvent(new Event("wt:annotations-changed"));
    await new Promise((resolve) => setTimeout(resolve, 140));
    const orphan = document.querySelector(".annotations__item--orphan");
    return {
      recovered,
      orphanText: orphan?.querySelector(".annotations__note")?.textContent ?? "",
      orphanJumpDisabled: Boolean(orphan?.querySelector("button[disabled]")),
    };
  })()`);
  reporter.check(
    "quotes recover after text shifts and broken anchors are flagged as orphaned",
    annotationRecovery.recovered === true &&
      annotationRecovery.orphanText.includes("no longer matches") &&
      annotationRecovery.orphanJumpDisabled === true,
    JSON.stringify(annotationRecovery),
  );

  const deleted = await cdp.evaluate(`(async () => {
    const bookmark = [...document.querySelectorAll(".annotations__item")].find((item) => item.textContent.includes("Bookmark"));
    const button = [...(bookmark?.querySelectorAll("button") ?? [])].find((el) => (el.getAttribute("aria-label") ?? "").startsWith("Delete annotation"));
    button?.click();
    await new Promise((resolve) => setTimeout(resolve, 140));
    const stored = JSON.parse(localStorage.getItem("wt:annotations") ?? "[]");
    return {
      deleted: Boolean(button),
      count: stored.length,
      bookmarkGone: !document.querySelector(".annotation-bookmark"),
      panelCount: document.querySelector(".annotations__count")?.textContent,
    };
  })()`);
  reporter.check(
    "deleting an annotation removes its marker and storage row",
    deleted.deleted === true && deleted.count === 2 && deleted.bookmarkGone === true && deleted.panelCount === "2",
    JSON.stringify(deleted),
  );

  await cdp.evaluate("localStorage.removeItem('wt:annotations')");
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));

  // ---- offline save + service worker ---------------------------------------
  await goto(cdp, server.origin, STORY);
  let swState = { supported: false, active: false, controller: false };
  for (let attempt = 0; attempt < 80; attempt += 1) {
    swState = await cdp.evaluate(`(async () => {
      if (!("serviceWorker" in navigator)) return { supported: false, active: false, controller: false };
      const ready = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 100)),
      ]);
      return {
        supported: true,
        active: Boolean(ready && ready.active),
        controller: Boolean(navigator.serviceWorker.controller),
      };
    })()`);
    if (swState.active && swState.controller) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  reporter.check(
    "the service worker activates and controls the story page",
    swState.supported && swState.active && swState.controller,
    JSON.stringify(swState),
  );

  await cdp.evaluate(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const raw = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (raw.includes("api.wishingtales.tech/audio/")) {
        return Promise.resolve(
          new Response(new Uint8Array(1024).fill(7), {
            status: 200,
            headers: {
              "content-type": "audio/mpeg",
              "content-length": "1024",
              "access-control-allow-origin": "*",
              "accept-ranges": "bytes",
            },
          }),
        );
      }
      return original(input, init);
    };
  })()`);
  await cdp.evaluate("document.querySelector('.offline__button')?.click()");
  let offlineSaved = null;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    offlineSaved = await cdp.evaluate(`(async () => {
      const record = JSON.parse(localStorage.getItem("wt:offline") ?? "[]")[0] ?? null;
      if (!record) {
        return { record: null, button: document.querySelector(".offline__button")?.textContent ?? "" };
      }
      const pages = await caches.open("wt-offline-pages-v1");
      const assets = await caches.open("wt-offline-assets-v1");
      const audio = await caches.open("wt-offline-audio-v1");
      const assetPaths = (await assets.keys()).map((request) => new URL(request.url).pathname);
      return {
        record,
        pageCached: Boolean(await pages.match(record.url, { ignoreVary: true })),
        assetCount: assetPaths.length,
        hasStatic: assetPaths.some((path) => path.startsWith("/_next/static/")),
        hasCss: assetPaths.some((path) => path.endsWith(".css")),
        hasCover: assetPaths.some((path) => path.startsWith("/covers/")),
        audioCached: Boolean(record.audioUrl && (await audio.match(record.audioUrl, { ignoreVary: true }))),
        button: document.querySelector(".offline__button")?.textContent ?? "",
        status: document.querySelector(".offline__status")?.textContent.trim() ?? "",
      };
    })()`);
    if (offlineSaved.record?.slug === "the-first-lantern" && offlineSaved.pageCached && offlineSaved.audioCached) break;
  }
  reporter.check(
    "Save offline caches the page, its assets and the narration",
    offlineSaved?.record?.slug === "the-first-lantern" &&
      offlineSaved.record?.version === 1 &&
      offlineSaved.pageCached &&
      offlineSaved.assetCount > 0 &&
      offlineSaved.hasStatic &&
      offlineSaved.hasCss &&
      offlineSaved.hasCover &&
      offlineSaved.audioCached &&
      offlineSaved.button === "Remove offline copy" &&
      offlineSaved.status.includes("Saved with narration"),
    JSON.stringify(offlineSaved),
  );

  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const offlineStory = await cdp.evaluate(`(async () => {
    const imageLoaded = await new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth > 0);
      image.onerror = () => resolve(false);
      image.src = "/covers/the-first-lantern.png";
    });
    return {
      h1: document.querySelector("h1")?.textContent.trim() ?? "",
      prose: (document.querySelector(".prose p")?.textContent ?? "").slice(0, 32),
      button: document.querySelector(".offline__button")?.textContent ?? "",
      imageLoaded,
    };
  })()`);
  const offlineAudio = await cdp.evaluate(`(async () => {
    const record = JSON.parse(localStorage.getItem("wt:offline") ?? "[]")[0];
    if (!record?.audioUrl) return null;
    const range = async (header) => {
      const response = await fetch(record.audioUrl, { headers: { Range: header } });
      const buffer = await response.arrayBuffer();
      return {
        status: response.status,
        range: response.headers.get("content-range"),
        length: buffer.byteLength,
        type: response.headers.get("content-type"),
      };
    };
    return {
      first: await range("bytes=0-9"),
      suffix: await range("bytes=-5"),
      open: await range("bytes=1020-"),
      invalid: await range("bytes=2000-"),
    };
  })()`);
  reporter.check(
    "a saved story and its narration work with the network offline",
    offlineStory.h1.includes("First Lantern") &&
      offlineStory.prose.length > 10 &&
      offlineStory.imageLoaded &&
      offlineAudio?.first.status === 206 &&
      offlineAudio.first.length === 10 &&
      offlineAudio.first.range === "bytes 0-9/1024" &&
      (offlineAudio.first.type ?? "").includes("audio/mpeg") &&
      offlineAudio.suffix.status === 206 &&
      offlineAudio.suffix.length === 5 &&
      offlineAudio.suffix.range === "bytes 1019-1023/1024" &&
      offlineAudio.open.status === 206 &&
      offlineAudio.open.length === 4 &&
      offlineAudio.open.range === "bytes 1020-1023/1024" &&
      offlineAudio.invalid.status === 416,
    JSON.stringify({ offlineStory, offlineAudio }),
  );

  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 120));
  const beforeRemove = await cdp.evaluate("document.querySelector('.offline__button')?.textContent ?? ''");
  await cdp.evaluate("document.querySelector('.offline__button')?.click()");
  let offlineRemoved = null;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 80));
    offlineRemoved = await cdp.evaluate(`(async () => {
      const record = JSON.parse(localStorage.getItem("wt:offline") ?? "[]")[0] ?? null;
      const pages = await caches.open("wt-offline-pages-v1");
      const audio = await caches.open("wt-offline-audio-v1");
      return {
        record,
        pageCached: record ? Boolean(await pages.match(record.url, { ignoreVary: true })) : false,
        audioCached: record?.audioUrl ? Boolean(await audio.match(record.audioUrl, { ignoreVary: true })) : false,
        button: document.querySelector(".offline__button")?.textContent ?? "",
      };
    })()`);
    if (!offlineRemoved.record) break;
  }
  reporter.check(
    "removing the offline copy deletes its cached page and narration",
    beforeRemove === "Remove offline copy" &&
      offlineRemoved &&
      !offlineRemoved.record &&
      !offlineRemoved.pageCached &&
      !offlineRemoved.audioCached,
    JSON.stringify({ beforeRemove, offlineRemoved }),
  );

  // ---- desktop opens the settings panel and the comfort group ----------------
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 800, deviceScaleFactor: 1, mobile: false });
  await goto(cdp, server.origin, STORY);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await cdp.evaluate("document.querySelector('.controls__comfort > summary')?.click()");
  await new Promise((resolve) => setTimeout(resolve, 80));
  const desktopControls = await cdp.evaluate(`(() => {
    const details = document.querySelector("details.controls");
    const panel = document.querySelector(".controls__panel");
    const comfort = document.querySelector(".controls__comfort");
    return {
      open: details?.open,
      panelHeight: Math.round(panel?.getBoundingClientRect().height ?? 0),
      summary: getComputedStyle(document.querySelector(".controls__summary")).display,
      comfortOpen: comfort?.open,
      comfortPanelHeight: Math.round(document.querySelector(".controls__comfort-panel")?.getBoundingClientRect().height ?? 0),
      comfortButtons: [...document.querySelectorAll(".controls__comfort-panel button")].filter((button) => button.getBoundingClientRect().height > 0).length,
    };
  })()`);
  reporter.check(
    "desktop opens the settings panel and its comfort controls",
    desktopControls.open === true &&
      desktopControls.panelHeight > 80 &&
      desktopControls.summary === "none" &&
      desktopControls.comfortOpen === true &&
      desktopControls.comfortPanelHeight > 0 &&
      desktopControls.comfortButtons === 6,
    JSON.stringify(desktopControls),
  );
  await cdp.evaluate(`(() => {
    document.querySelector(".controls__comfort > summary")?.click();
    const prose = document.querySelector(".prose");
    if (!prose) return;
    window.scrollTo({ top: window.scrollY + prose.getBoundingClientRect().top - 200, left: 0, behavior: "instant" });
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const stickyBar = await cdp.evaluate(`(() => {
    const header = document.querySelector(".header").getBoundingClientRect();
    const controls = document.querySelector("details.controls");
    const rect = controls.getBoundingClientRect();
    return {
      headerBottom: Math.round(header.bottom),
      controlsTop: Math.round(rect.top),
      background: getComputedStyle(controls).backgroundColor,
    };
  })()`);
  reporter.check(
    "the sticky settings panel meets the header with an opaque surface",
    Math.abs(stickyBar.controlsTop - stickyBar.headerBottom) <= 1 &&
      stickyBar.background !== "rgba(0, 0, 0, 0)" &&
      stickyBar.background !== "transparent",
    JSON.stringify(stickyBar),
  );
} finally {
  close();
  server.close();
}

reporter.finish();
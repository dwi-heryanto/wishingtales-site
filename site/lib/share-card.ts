import { formatDuration } from "./stats.ts";
import type { ProfileCard } from "./profile.ts";

/**
 * Shareable quote and reading-achievement cards (task 38): drawn on a local canvas,
 * shared through the Web Share API when the browser supports files, otherwise
 * downloaded as a PNG. Nothing is uploaded.
 */
export const CARD_SIZE = 1080;
const PAPER = "#f7f2ea";
const INK = "#241d18";
const MUTED = "#6b5f54";
const ACCENT = "#b4552a";
const RULE = "#d6cbbc";
const SERIF = 'Georgia, "Times New Roman", serif';

export type QuoteCardInput = {
  slug: string;
  title: string;
  quote: string;
};

export type AchievementCardInput = {
  totalSeconds: number;
  finished: number;
  streak: number;
  badges: string[];
  earned: number;
  totalBadges: number;
  dateLabel: string;
};

export type ShareResult = "shared" | "downloaded" | "cancelled";

export function cardFileName(prefix: string, slug?: string): string {
  const cleanPrefix = prefix.replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "card";
  const cleanSlug = (slug ?? "").replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return cleanSlug ? `${cleanPrefix}-${cleanSlug}.png` : `${cleanPrefix}.png`;
}

export function quoteFontSize(length: number): number {
  if (length <= 120) return 64;
  if (length <= 220) return 54;
  return 46;
}

const QUOTE_TOP = 250;
const QUOTE_RULE_Y = 884;

/** Top edge that centres the wrapped quote between the quote mark and the footer rule. */
export function quoteBlockTop(lineCount: number, lineHeight: number): number {
  const total = Math.max(0, lineCount) * lineHeight;
  const spare = Math.max(0, QUOTE_RULE_Y - QUOTE_TOP - total);
  return Math.round(QUOTE_TOP + spare / 2);
}

export function achievementRows(input: AchievementCardInput): { label: string; value: string }[] {
  return [
    { label: "Total reading", value: formatDuration(input.totalSeconds) },
    { label: "Stories finished", value: String(input.finished) },
    { label: "Current streak", value: `${input.streak} ${input.streak === 1 ? "day" : "days"}` },
    { label: "Badges earned", value: `${input.earned} of ${input.totalBadges}` },
  ];
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  if (maxLines <= 0) return [];
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const all: string[] = [];
  let line = "";

  function pushLine() {
    if (!line) return;
    all.push(line);
    line = "";
  }

  function takeFittingPrefix(rest: string): string {
    let end = rest.length;
    while (end > 1 && ctx.measureText(rest.slice(0, end)).width > maxWidth) end -= 1;
    return rest.slice(0, end);
  }

  for (const word of words) {
    if (ctx.measureText(word).width <= maxWidth) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) pushLine();
      line = line ? `${line} ${word}` : word;
      continue;
    }

    // A single word wider than the measure (for example an unbroken display
    // name) is hard-broken across lines instead of clipping past the card.
    pushLine();
    let rest = word;
    while (rest.length > 0) {
      const part = takeFittingPrefix(rest);
      line = part;
      pushLine();
      rest = rest.slice(part.length);
    }
  }
  pushLine();

  if (all.length <= maxLines) return all;
  const kept = all.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function newCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  return canvas;
}

function paintBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, CARD_SIZE - 88, CARD_SIZE - 88);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(44, 44, 12, 180);
}

export function drawQuoteCard(canvas: HTMLCanvasElement, input: QuoteCardInput): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  paintBackground(ctx);
  ctx.textBaseline = "top";

  ctx.fillStyle = ACCENT;
  ctx.font = `italic 150px ${SERIF}`;
  ctx.fillText("“", 80, 70);

  const quote = input.quote.trim();
  const size = quoteFontSize(quote.length);
  ctx.fillStyle = INK;
  ctx.font = `italic ${size}px ${SERIF}`;
  const lines = wrapCanvasText(ctx, quote, 880, size <= 46 ? 10 : size <= 54 ? 9 : 7);
  const lineHeight = Math.round(size * 1.28);
  let y = quoteBlockTop(lines.length, lineHeight);
  for (const line of lines) {
    ctx.fillText(line, 100, y);
    y += lineHeight;
  }

  ctx.fillStyle = RULE;
  ctx.fillRect(100, 884, 880, 2);
  ctx.fillStyle = INK;
  ctx.font = `600 34px ${SERIF}`;
  let titleY = 908;
  for (const line of wrapCanvasText(ctx, input.title, 780, 2)) {
    ctx.fillText(line, 100, titleY);
    titleY += 42;
  }
  ctx.fillStyle = ACCENT;
  ctx.font = `600 26px ${SERIF}`;
  ctx.fillText("WishingTales · wishingtales.tech", 100, 1010);
}

export function drawAchievementCard(canvas: HTMLCanvasElement, input: AchievementCardInput): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  paintBackground(ctx);
  ctx.textBaseline = "top";

  ctx.fillStyle = ACCENT;
  ctx.font = `600 26px ${SERIF}`;
  ctx.fillText("WishingTales · reading", 100, 110);
  ctx.fillStyle = INK;
  ctx.font = `600 66px ${SERIF}`;
  ctx.fillText("Reading so far", 100, 160);

  ctx.font = `600 108px ${SERIF}`;
  ctx.fillText(formatDuration(input.totalSeconds), 100, 270);
  ctx.fillStyle = MUTED;
  ctx.font = `30px ${SERIF}`;
  ctx.fillText("total time spent in stories", 104, 394);

  const rows = achievementRows(input).slice(1);
  let y = 480;
  for (const row of rows) {
    ctx.fillStyle = MUTED;
    ctx.font = `28px ${SERIF}`;
    ctx.fillText(row.label, 100, y + 6);
    ctx.fillStyle = INK;
    ctx.font = `600 44px ${SERIF}`;
    ctx.fillText(row.value, 620, y);
    ctx.fillStyle = RULE;
    ctx.fillRect(100, y + 62, 880, 2);
    y += 92;
  }

  ctx.fillStyle = MUTED;
  ctx.font = `28px ${SERIF}`;
  ctx.fillText("Earned badges", 100, y + 12);
  ctx.fillStyle = INK;
  ctx.font = `32px ${SERIF}`;
  const badgeText = input.badges.length > 0 ? input.badges.join(" · ") : "Your reading journey is just beginning.";
  let badgeY = y + 60;
  for (const line of wrapCanvasText(ctx, badgeText, 880, 3)) {
    ctx.fillText(line, 100, badgeY);
    badgeY += 42;
  }

  ctx.fillStyle = ACCENT;
  ctx.font = `600 26px ${SERIF}`;
  ctx.fillText(`WishingTales · ${input.dateLabel}`, 100, 1010);
}

export function drawProfileCard(canvas: HTMLCanvasElement, input: ProfileCard): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  paintBackground(ctx);
  ctx.textBaseline = "top";

  ctx.fillStyle = ACCENT;
  ctx.font = `600 26px ${SERIF}`;
  ctx.fillText("WishingTales · reader card", 100, 100);

  const avatarX = 190;
  const avatarY = 260;
  const avatarRadius = 88;
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
  ctx.fillStyle = input.tone.background;
  ctx.fill();
  ctx.fillStyle = input.tone.color;
  ctx.font = `600 64px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(input.initials, avatarX, avatarY + 4);
  ctx.textAlign = "start";
  ctx.textBaseline = "top";

  ctx.fillStyle = INK;
  ctx.font = `600 68px ${SERIF}`;
  let nameY = 214;
  for (const line of wrapCanvasText(ctx, input.name, 620, 2)) {
    ctx.fillText(line, 320, nameY);
    nameY += 82;
  }

  ctx.fillStyle = RULE;
  ctx.fillRect(100, 440, 880, 2);

  ctx.fillStyle = MUTED;
  ctx.font = `28px ${SERIF}`;
  ctx.fillText("Home genres", 100, 500);
  ctx.fillStyle = INK;
  ctx.font = `600 42px ${SERIF}`;
  const genreText = input.genres.length > 0 ? input.genres.join(" · ") : "Open to every shelf";
  let genreY = 548;
  for (const line of wrapCanvasText(ctx, genreText, 880, 2)) {
    ctx.fillText(line, 100, genreY);
    genreY += 54;
  }

  ctx.fillStyle = MUTED;
  ctx.font = `28px ${SERIF}`;
  ctx.fillText("Reading goal", 100, 720);
  ctx.fillStyle = INK;
  ctx.font = `600 46px ${SERIF}`;
  ctx.fillText(input.goalLabel, 100, 764);

  ctx.fillStyle = RULE;
  ctx.fillRect(100, 900, 880, 2);
  ctx.fillStyle = ACCENT;
  ctx.font = `600 26px ${SERIF}`;
  const footer = input.readerSinceYear ? `Reader since ${input.readerSinceYear}` : "WishingTales reader";
  ctx.fillText(footer, 100, 1010);
  ctx.textAlign = "end";
  ctx.fillText("wishingtales.tech", 980, 1010);
  ctx.textAlign = "start";
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the card"))), "image/png");
  return promise;
}

export async function shareOrDownload(
  blob: Blob,
  filename: string,
  title: string,
  text: string,
): Promise<ShareResult> {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File !== "undefined"
  ) {
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title, text });
        return "shared";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      }
    }
  }
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  return "downloaded";
}

export async function shareQuoteCard(input: QuoteCardInput): Promise<ShareResult> {
  const canvas = newCanvas();
  drawQuoteCard(canvas, input);
  const blob = await canvasToPngBlob(canvas);
  return shareOrDownload(
    blob,
    cardFileName("quote", input.slug),
    `A quote from ${input.title}`,
    `“${input.quote}” from ${input.title} on WishingTales`,
  );
}

export async function shareProfileCard(input: ProfileCard): Promise<ShareResult> {
  const canvas = newCanvas();
  drawProfileCard(canvas, input);
  const blob = await canvasToPngBlob(canvas);
  return shareOrDownload(
    blob,
    cardFileName("reader-card"),
    "My reading profile on WishingTales",
    "My reading profile on WishingTales.",
  );
}

export async function shareAchievementCard(input: AchievementCardInput): Promise<ShareResult> {
  const canvas = newCanvas();
  drawAchievementCard(canvas, input);
  const blob = await canvasToPngBlob(canvas);
  return shareOrDownload(
    blob,
    cardFileName("reading-card"),
    "My reading on WishingTales",
    `Reading so far on WishingTales: ${formatDuration(input.totalSeconds)} read, ${input.finished} stories finished.`,
  );
}

import { BEDTIME_THEME_COLOR, THEME_COLORS, isReaderTheme } from "@/lib/theme";

/** The three reading modes. "normal" is the default page; the other two are story modes. */
export type ReaderMode = "normal" | "read-aloud" | "bedtime";

export const READER_MODE_KEY = "wt:mode";
/** Fired on `window` whenever the mode changes, so every client island stays in step. */
export const READER_MODE_EVENT = "wt:mode-changed";

/** What the pre-paint script applied (or the mode currently on <html>). */
export function currentReaderMode(): ReaderMode {
  if (typeof document === "undefined") return "normal";
  const applied = document.documentElement.getAttribute("data-mode");
  return applied === "read-aloud" || applied === "bedtime" ? applied : "normal";
}

function reflectMode(mode: ReaderMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (mode === "normal") {
    root.removeAttribute("data-mode");
  } else {
    root.setAttribute("data-mode", mode);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const theme = root.getAttribute("data-reader-theme");
    const bedtime = mode === "bedtime" && Boolean(document.querySelector(".reader"));
    meta.setAttribute(
      "content",
      bedtime ? BEDTIME_THEME_COLOR : isReaderTheme(theme) ? THEME_COLORS[theme] : THEME_COLORS.light,
    );
  }
}

/** Apply a mode to <html>, persist it and tell the reader islands. */
export function applyReaderMode(mode: ReaderMode): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  reflectMode(mode);
  try {
    localStorage.setItem(READER_MODE_KEY, mode);
  } catch {
    /* private mode — the mode still applies for this page view */
  }
  window.dispatchEvent(new CustomEvent<{ mode: ReaderMode }>(READER_MODE_EVENT, { detail: { mode } }));
}

/**
 * Adopt a mode from another tab's `storage` event: update this tab's DOM without
 * writing localStorage again (which would echo the event back).
 */
export function adoptStoredReaderMode(value: string | null): ReaderMode {
  const mode: ReaderMode = value === "read-aloud" || value === "bedtime" ? value : "normal";
  reflectMode(mode);
  return mode;
}

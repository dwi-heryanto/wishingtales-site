"use client";

import { useEffect, useRef, useState } from "react";
import {
  READER_MODE_EVENT,
  READER_MODE_KEY,
  adoptStoredReaderMode,
  applyReaderMode,
  currentReaderMode,
  type ReaderMode,
} from "@/lib/reader-mode";
import { BEDTIME_THEME_COLOR, THEME_COLORS } from "@/lib/theme";

const SCALES = [
  { label: "A", value: "1", title: "Smaller text", size: "0.8rem" },
  { label: "A", value: "1.12", title: "Standard text", size: "0.95rem" },
  { label: "A", value: "1.26", title: "Larger text", size: "1.1rem" },
];

const LEADING = [
  { label: "Tight", value: "1.55", title: "Tight spacing" },
  { label: "Normal", value: "1.68", title: "Normal spacing" },
  { label: "Loose", value: "1.9", title: "Loose spacing" },
];

const THEMES = [
  { id: "light", label: "Light" },
  { id: "sepia", label: "Sepia" },
  { id: "dusk", label: "Dusk" },
  { id: "dark", label: "Dark" },
] as const;

const OVERLAYS = [
  { id: "none", label: "None" },
  { id: "cream", label: "Cream" },
  { id: "rose", label: "Rose" },
  { id: "mint", label: "Mint" },
  { id: "blue", label: "Blue" },
] as const;

type ThemeId = (typeof THEMES)[number]["id"];
type OverlayId = (typeof OVERLAYS)[number]["id"];
const DEFAULT_SCALE = "1.12";
const DEFAULT_LEADING = "1.68";

function read(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode — preferences simply do not persist */
  }
}

/**
 * Reading settings. Collapsed behind one line on phones (the story is the point),
 * open by default from tablet up. Every choice is applied to <html> and kept in
 * localStorage so it survives navigation; the pre-paint script in the layout
 * applies it again before the next page renders.
 *
 * Native radios rather than toggle buttons (ADR-0009): the three sizes are mutually
 * exclusive, so the platform announces "2 of 3" and arrow keys move between them for
 * free. The visible "A" is a glyph, not a name — each input carries the name a screen
 * reader needs ("Larger text"), which the old `title` attribute only implied. The
 * 44px target is CSS (.control-option), not padding on the glyph.
 *
 * `defaultTheme` is the theme a page falls back to when the reader has never chosen one.
 * An adult page hands in "dusk" (ADR-0002's fourth amendment), and the stored choice still
 * wins over it: the ADR asks for a different default, not for overruling an accessibility
 * setting.
 */
export function ReaderControls({ defaultTheme }: { defaultTheme?: ThemeId }) {
  const [scale, setScale] = useState(DEFAULT_SCALE);
  const [leading, setLeading] = useState(DEFAULT_LEADING);
  const [theme, setTheme] = useState<ThemeId>("light");
  const [mode, setMode] = useState<ReaderMode>("normal");
  const [font, setFont] = useState<"serif" | "sans">("serif");
  const [tracking, setTracking] = useState(false);
  const [wordSpacing, setWordSpacing] = useState(false);
  const [overlay, setOverlay] = useState<OverlayId>("none");
  const [ruler, setRuler] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const readAloud = mode === "read-aloud";
  const bedtime = mode === "bedtime";
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const bedtimeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousModeRef = useRef<ReaderMode>("normal");

  // Adopt whatever the pre-paint script already applied.
  useEffect(() => {
    setScale(read("wt:scale", DEFAULT_SCALE));
    setLeading(read("wt:leading", DEFAULT_LEADING));
    /*
     * Adopt what the pre-paint script actually applied. It knows the page's default from
     * the URL (ADR-0002's third amendment), so asking the OS again here would let the
     * control disagree with the page it is on.
     */
    const storedTheme = read("wt:theme", "");
    const applied = document.documentElement.getAttribute("data-reader-theme");
    setTheme(
      THEMES.some((option) => option.id === storedTheme)
        ? (storedTheme as ThemeId)
        : THEMES.some((option) => option.id === applied)
          ? (applied as ThemeId)
          : (defaultTheme ?? "light"),
    );
    setMode(currentReaderMode());
    setFont(read("wt:font", "serif") === "sans" ? "sans" : "serif");
    setTracking(read("wt:tracking", "normal") === "wide");
    setWordSpacing(read("wt:word-spacing", "normal") === "wide");
    const storedOverlay = read("wt:overlay", "none");
    setOverlay(OVERLAYS.some((option) => option.id === storedOverlay) ? (storedOverlay as OverlayId) : "none");
    setRuler(read("wt:ruler", "off") === "on");
    setReduceMotion(read("wt:reduce-motion", "off") === "on");
  }, [defaultTheme]);

  // Desktop keeps the panel open without a summary (ADR-0009). Modern Chromium hides
  // closed <details> content with content-visibility, so display:flex alone is not
  // enough: open the element once there is room for the panel.
  useEffect(() => {
    const query = window.matchMedia("(min-width: 40rem)");
    const sync = () => {
      if (query.matches && detailsRef.current) detailsRef.current.open = true;
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // BedtimeMode or another tab can change the mode; keep the controls in step.
  useEffect(() => {
    const sync = () => setMode(currentReaderMode());
    const onStorage = (event: StorageEvent) => {
      if (event.key !== READER_MODE_KEY) return;
      setMode(adoptStoredReaderMode(event.newValue));
    };
    window.addEventListener(READER_MODE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(READER_MODE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Returning from Bedtime Mode should not drop focus onto the body.
  useEffect(() => {
    const previous = previousModeRef.current;
    previousModeRef.current = mode;
    if (previous !== "bedtime" || mode === "bedtime") return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (bedtimeButtonRef.current && bedtimeButtonRef.current.offsetParent === null && detailsRef.current) {
      detailsRef.current.open = true;
    }
    bedtimeButtonRef.current?.focus();
  }, [mode]);

  function applyScale(value: string) {
    setScale(value);
    write("wt:scale", value);
    document.documentElement.style.setProperty("--reader-scale", value);
  }

  function applyLeading(value: string) {
    setLeading(value);
    write("wt:leading", value);
    document.documentElement.style.setProperty("--reader-leading", value);
  }

  function applyFont(next: "serif" | "sans") {
    setFont(next);
    write("wt:font", next);
    if (next === "sans") document.documentElement.setAttribute("data-reader-font", "sans");
    else document.documentElement.removeAttribute("data-reader-font");
  }

  function toggleTracking() {
    const next = !tracking;
    setTracking(next);
    write("wt:tracking", next ? "wide" : "normal");
    if (next) document.documentElement.setAttribute("data-reader-tracking", "wide");
    else document.documentElement.removeAttribute("data-reader-tracking");
  }

  function toggleWordSpacing() {
    const next = !wordSpacing;
    setWordSpacing(next);
    write("wt:word-spacing", next ? "wide" : "normal");
    if (next) document.documentElement.setAttribute("data-reader-word-spacing", "wide");
    else document.documentElement.removeAttribute("data-reader-word-spacing");
  }

  function applyOverlay(next: OverlayId) {
    setOverlay(next);
    write("wt:overlay", next);
    if (next === "none") document.documentElement.removeAttribute("data-reader-overlay");
    else document.documentElement.setAttribute("data-reader-overlay", next);
  }

  function cycleOverlay() {
    const index = OVERLAYS.findIndex((option) => option.id === overlay);
    applyOverlay(OVERLAYS[(index + 1) % OVERLAYS.length].id);
  }

  function toggleRuler() {
    const next = !ruler;
    setRuler(next);
    write("wt:ruler", next ? "on" : "off");
    if (next) document.documentElement.setAttribute("data-reader-ruler", "on");
    else document.documentElement.removeAttribute("data-reader-ruler");
    window.dispatchEvent(new Event("wt:ruler-changed"));
  }

  function toggleReduceMotion() {
    const next = !reduceMotion;
    setReduceMotion(next);
    write("wt:reduce-motion", next ? "on" : "off");
    if (next) document.documentElement.setAttribute("data-reduce-motion", "on");
    else document.documentElement.removeAttribute("data-reduce-motion");
  }

  function applyTheme(value: ThemeId) {
    setTheme(value);
    write("wt:theme", value);
    document.documentElement.setAttribute("data-reader-theme", value);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        "content",
        document.documentElement.getAttribute("data-mode") === "bedtime"
          ? BEDTIME_THEME_COLOR
          : THEME_COLORS[value],
      );
    }
  }

  function toggleMode(next: Exclude<ReaderMode, "normal">) {
    const target: ReaderMode = mode === next ? "normal" : next;
    applyReaderMode(target);
    setMode(target);
  }

  return (
    <details className="controls" ref={detailsRef}>
      <summary className="controls__summary">
        Reading settings
        <span className="visually-hidden">: text size, spacing, theme, comfort, read-aloud and bedtime mode</span>
      </summary>

      <div className="controls__panel">
        <fieldset className="controls__group">
          <legend className="controls__label">Text size</legend>
          <span className="controls__options">
          {SCALES.map((option) => (
            <label key={option.value} className="control-option">
              <input
                type="radio"
                name="reader-scale"
                value={option.value}
                checked={scale === option.value}
                onChange={() => applyScale(option.value)}
                aria-label={option.title}
              />
              <span className="control" style={{ fontSize: option.size }} aria-hidden="true">
                {option.label}
              </span>
            </label>
          ))}
          </span>
        </fieldset>

        <fieldset className="controls__group">
          <legend className="controls__label">Spacing</legend>
          <span className="controls__options">
          {LEADING.map((option) => (
            <label key={option.value} className="control-option">
              <input
                type="radio"
                name="reader-leading"
                value={option.value}
                checked={leading === option.value}
                onChange={() => applyLeading(option.value)}
                aria-label={option.title}
              />
              <span className="control control--text" aria-hidden="true">
                {option.label}
              </span>
            </label>
          ))}
          </span>
        </fieldset>

        <fieldset className="controls__group">
          <legend className="controls__label">Theme</legend>
          <span className="swatches">
            {THEMES.map((option) => (
              <label key={option.id} className="control-option control-option--swatch">
                <input
                  type="radio"
                  name="reader-theme"
                  value={option.id}
                  checked={theme === option.id}
                  onChange={() => applyTheme(option.id)}
                  aria-label={option.label + " theme"}
                />
                <span className={"swatch swatch--" + option.id} aria-hidden="true" />
              </label>
            ))}
          </span>
        </fieldset>

        <div className="controls__group controls__group--inline">
          <button
            type="button"
            className="control control--text"
            aria-pressed={readAloud}
            onClick={() => toggleMode("read-aloud")}
          >
            Read-aloud mode
          </button>
          <button
            ref={bedtimeButtonRef}
            type="button"
            className="control control--text"
            aria-pressed={bedtime}
            onClick={() => toggleMode("bedtime")}
          >
            Bedtime mode
          </button>
        </div>

        <details className="controls__comfort">
          <summary className="control control--text">Comfort</summary>
          <div className="controls__comfort-panel">
            <button
              type="button"
              className="control control--text"
              aria-pressed={font === "sans"}
              onClick={() => applyFont(font === "sans" ? "serif" : "sans")}
            >
              Sans serif
            </button>
            <button
              type="button"
              className="control control--text"
              aria-pressed={tracking}
              onClick={toggleTracking}
            >
              Letter spacing
            </button>
            <button
              type="button"
              className="control control--text"
              aria-pressed={wordSpacing}
              onClick={toggleWordSpacing}
            >
              Word spacing
            </button>
            <button
              type="button"
              className="control control--text"
              aria-pressed={ruler}
              onClick={toggleRuler}
            >
              Reading ruler
            </button>
            <button
              type="button"
              className="control control--text"
              aria-label={"Tint: " + OVERLAYS.find((option) => option.id === overlay)?.label + "; change screen tint"}
              onClick={cycleOverlay}
            >
              Tint: {OVERLAYS.find((option) => option.id === overlay)?.label}
            </button>
            <button
              type="button"
              className="control control--text"
              aria-pressed={reduceMotion}
              onClick={toggleReduceMotion}
            >
              Reduce motion
            </button>
          </div>
        </details>
      </div>
    </details>
  );
}

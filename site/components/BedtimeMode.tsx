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

const SPEED_KEY = "wt:bedtime-speed";
const SPEEDS = [
  { label: "Slow", pixelsPerSecond: 16 },
  { label: "Normal", pixelsPerSecond: 28 },
  { label: "Fast", pixelsPerSecond: 44 },
] as const;

type WakeLockState = "idle" | "held" | "unavailable";

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

/** Narrow the Screen Wake Lock API without trusting its shape. */
function wakeLockApi(): WakeLockLike | null {
  if (typeof navigator === "undefined") return null;
  const nav: Navigator & { wakeLock?: unknown } = navigator;
  const value = nav.wakeLock;
  if (!value || typeof value !== "object") return null;
  if (!("request" in value) || typeof value.request !== "function") return null;
  return value as WakeLockLike;
}

function readSpeedIndex(): number {
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    if (raw === null) return 1;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 && value < SPEEDS.length ? value : 1;
  } catch {
    return 1;
  }
}

/**
 * Bedtime Mode: a dim, distraction-free reader for a parent reading aloud.
 * The mode lives on <html data-mode="bedtime"> (so the pre-paint script can apply it
 * before the first paint); this component owns auto-scroll, tap-to-pause, speed and
 * the Screen Wake Lock while that mode is on. Everything is local: no network.
 */
export function BedtimeMode() {
  const [active, setActive] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(1);
  const [wakeLockState, setWakeLockState] = useState<WakeLockState>("idle");
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const wasActiveRef = useRef(false);
  const initialisedRef = useRef(false);

  // Adopt the stored mode and stay in step with ReaderControls / other tabs.
  useEffect(() => {
    setSpeedIndex(readSpeedIndex());
    setActive(currentReaderMode() === "bedtime");

    const sync = (event: Event) => {
      let mode: ReaderMode = currentReaderMode();
      if (event instanceof CustomEvent) {
        const detail: unknown = event.detail;
        if (detail && typeof detail === "object" && "mode" in detail) {
          const candidate = detail.mode;
          if (candidate === "bedtime" || candidate === "read-aloud" || candidate === "normal") {
            mode = candidate;
          }
        }
      }
      setActive(mode === "bedtime");
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== READER_MODE_KEY) return;
      setActive(adoptStoredReaderMode(event.newValue) === "bedtime");
    };
    window.addEventListener(READER_MODE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(READER_MODE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Entering or leaving starts with auto-scroll paused.
  useEffect(() => {
    setScrolling(false);
  }, [active]);

  // On a user-initiated entry, move focus into the toolbar; initial load stays put.
  useEffect(() => {
    if (!initialisedRef.current) {
      initialisedRef.current = true;
      wasActiveRef.current = active;
      return;
    }
    if (active && !wasActiveRef.current) toolbarRef.current?.focus();
    wasActiveRef.current = active;
  }, [active]);

  // Keep the screen awake while the parent is reading aloud.
  useEffect(() => {
    if (!active) {
      setWakeLockState("idle");
      return;
    }
    const api = wakeLockApi();
    if (!api) {
      setWakeLockState("unavailable");
      return;
    }
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const acquire = () => {
      if (sentinel) return;
      void api
        .request("screen")
        .then((lock) => {
          if (cancelled) {
            void lock.release().catch(() => undefined);
            return;
          }
          sentinel = lock;
          setWakeLockState("held");
        })
        .catch(() => {
          if (!cancelled) setWakeLockState("unavailable");
        });
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      sentinel = null;
      acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel) void sentinel.release().catch(() => undefined);
      setWakeLockState("idle");
    };
  }, [active]);

  // Teleprompter auto-scroll: whole pixels accumulate at the chosen speed.
  useEffect(() => {
    if (!active || !scrolling) return;
    const root = document.documentElement;
    const previousBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    let frame = 0;
    let last = performance.now();
    let carry = 0;

    const step = (now: number) => {
      const elapsed = Math.min(Math.max((now - last) / 1000, 0), 0.1);
      last = now;
      if (window.scrollY >= root.scrollHeight - window.innerHeight - 1) {
        setScrolling(false);
        return;
      }
      carry += SPEEDS[speedIndex].pixelsPerSecond * elapsed;
      const pixels = Math.trunc(carry);
      if (pixels !== 0) {
        carry -= pixels;
        window.scrollBy(0, pixels);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      root.style.scrollBehavior = previousBehavior;
    };
  }, [active, scrolling, speedIndex]);

  // Tap the story to pause/resume, and Escape to leave the mode.
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") applyReaderMode("normal");
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".reader") || target.closest(".bedtime")) return;
      if (target.closest("a, button, input, select, textarea, label, summary, [role='button']")) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      setScrolling((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick);
    };
  }, [active]);

  const cycleSpeed = () => {
    setSpeedIndex((current) => {
      const next = (current + 1) % SPEEDS.length;
      try {
        localStorage.setItem(SPEED_KEY, String(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  };

  if (!active) return null;

  return (
    <div
      ref={toolbarRef}
      className="bedtime"
      role="region"
      aria-label="Bedtime mode controls"
      data-wake-lock={wakeLockState}
      tabIndex={-1}
    >
      <div className="bedtime__bar">
        <button type="button" className="bedtime__button" onClick={() => applyReaderMode("normal")}>
          Exit bedtime
        </button>
        <button type="button" className="bedtime__button" onClick={() => setScrolling((value) => !value)}>
          {scrolling ? "Pause scrolling" : "Start scrolling"}
        </button>
        <button type="button" className="bedtime__button" onClick={cycleSpeed}>
          Speed: {SPEEDS[speedIndex].label}
        </button>
      </div>
      <p className="bedtime__hint">Tap the story to pause or resume · Esc exits</p>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

/**
 * A one-line reading ruler: dims everything except a horizontal band that follows the
 * pointer, so the eye can hold its place in a long story. The preference lives on <html>
 * (`data-reader-ruler`) and in localStorage; the ReaderControls panel toggles it and
 * announces the change with `wt:ruler-changed`. Purely local, pointer-events: none.
 */
export function ReadingRuler() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const sync = () => setOn(document.documentElement.getAttribute("data-reader-ruler") === "on");
    sync();
    window.addEventListener("wt:ruler-changed", sync);
    return () => window.removeEventListener("wt:ruler-changed", sync);
  }, []);

  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let nextY = 0;
    const apply = () => {
      frame = 0;
      document.documentElement.style.setProperty("--reader-ruler-y", `${nextY}px`);
    };
    const onMove = (event: PointerEvent) => {
      nextY = event.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [on]);

  if (!on) return null;
  return <div className="reading-ruler" aria-hidden="true" />;
}

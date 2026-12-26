"use client";

import { useEffect } from "react";
import { addReadingSeconds, localDateKey, readStats, recordFinished, writeStats } from "@/lib/stats";

const EXTRA_SECONDS = 180;
const FLUSH_EVERY = 5;

export function ReadingStatsTracker({
  slug,
  title,
  url,
  genre,
  kind,
  readingTime,
}: {
  slug: string;
  title: string;
  url: string;
  genre: string;
  kind: "story" | "classic";
  readingTime: number;
}) {
  useEffect(() => {
    const cap = Math.max(60, readingTime * 60 + EXTRA_SECONDS);
    let accrued = 0;
    let total = 0;
    let markedFinished = false;

    const flush = () => {
      if (accrued <= 0) return;
      const seconds = accrued;
      accrued = 0;
      writeStats(addReadingSeconds(readStats(), seconds, localDateKey()));
    };

    const onTick = () => {
      if (document.visibilityState !== "visible" || total >= cap) return;
      accrued += 1;
      total += 1;
      if (accrued >= FLUSH_EVERY) flush();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    const onScroll = () => {
      if (markedFinished) return;
      const root = document.documentElement;
      const max = root.scrollHeight - root.clientHeight;
      if (max <= 0) return;
      const progress = (window.scrollY + window.innerHeight) / root.scrollHeight;
      if (progress < 0.95) return;
      markedFinished = true;
      const stats = readStats();
      if (stats.finished[slug]) return;
      writeStats(
        recordFinished(stats, {
          slug,
          title,
          url,
          genre,
          kind,
          minutes: readingTime,
          at: Date.now(),
        }),
      );
    };

    const interval = window.setInterval(onTick, 1000);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", onScroll);
      flush();
    };
  }, [slug, title, url, genre, kind, readingTime]);

  return null;
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BedtimeRoutine } from "@/components/BedtimeRoutine";
import { CoverImage } from "@/components/CoverImage";
import { formatDate, readingLabel } from "@/lib/format";
import { dateKeyLocal, isNightStory, pickNight, type NightStory } from "@/lib/night";

/**
 * The server renders the build date's pick; on a visitor whose local date differs (or
 * after local midnight) the island fetches the compact children's catalogue and picks
 * again with the same deterministic function, so "tonight" follows the reader's clock.
 */
function useNightStory(initialPick: NightStory, initialDate: string) {
  const [pick, setPick] = useState(initialPick);
  const [dateKey, setDateKey] = useState(initialDate);

  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      const localDate = dateKeyLocal();
      if (localDate === dateKey) return;
      try {
        const response = await fetch("/night-stories.json");
        if (!response.ok) return;
        const raw: unknown = await response.json();
        if (!Array.isArray(raw)) return;
        const next = pickNight(raw.filter(isNightStory), localDate);
        if (!cancelled && next) {
          setPick(next);
          setDateKey(localDate);
        }
      } catch {
        /* keep the server pick when the catalogue cannot be fetched */
      }
    };
    void sync();
    const timer = window.setInterval(() => {
      void sync();
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [dateKey]);

  return { pick, dateKey };
}

export function NightStoryCard({ initialPick, initialDate }: { initialPick: NightStory; initialDate: string }) {
  const { pick, dateKey } = useNightStory(initialPick, initialDate);

  return (
    <section className="sotw sotw--night" aria-labelledby="night-heading" data-night-slug={pick.slug}>
      <div className="sotw__copy">
        <p className="eyebrow">Story of the night · {formatDate(dateKey)}</p>
        <h2 className="sotw__title" id="night-heading">
          <Link href={pick.url}>{pick.title}</Link>
        </h2>
        <p className="sotw__summary">{pick.summary}</p>
        <p className="featured__meta">
          {readingLabel(pick.readingTime)} · {pick.byline}
        </p>
        <div className="actions">
          <Link className="btn btn--quiet" href={pick.url}>
            Read “{pick.title}”
          </Link>
          <Link className="btn btn--quiet" href="/tonight/">
            Tonight’s routine
          </Link>
        </div>
      </div>
      <div className="sotw__cover">
        <CoverImage entry={pick} sizes="(min-width: 48rem) 13rem, 60vw" />
      </div>
    </section>
  );
}

export function TonightPanel({ initialPick, initialDate }: { initialPick: NightStory; initialDate: string }) {
  const { pick, dateKey } = useNightStory(initialPick, initialDate);

  return (
    <>
      <section className="section section--tight">
        <p className="eyebrow">Story of the night · {formatDate(dateKey)}</p>
        <h1 className="lede">Tonight’s story</h1>
        <p className="lede__note">
          One story picked for tonight, and a small wind-down routine to go with it.
        </p>
      </section>
      <section className="night-pick" aria-labelledby="night-pick-heading" data-night-slug={pick.slug}>
        <div className="night-pick__cover">
          <CoverImage entry={pick} sizes="(min-width: 48rem) 13rem, 60vw" priority />
        </div>
        <div>
          <h2 className="night-pick__title" id="night-pick-heading">
            <Link href={pick.url}>{pick.title}</Link>
          </h2>
          <p className="night-pick__summary">{pick.summary}</p>
          <p className="featured__meta">
            {readingLabel(pick.readingTime)} · {pick.byline}
          </p>
          <div className="actions">
            <Link className="btn btn--ember" href={pick.url}>
              Read “{pick.title}”
            </Link>
            <Link className="btn btn--quiet" href="/browse/">
              Find another story
            </Link>
          </div>
        </div>
      </section>
      <BedtimeRoutine storyTitle={pick.title} storyUrl={pick.url} />
    </>
  );
}

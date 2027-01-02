import Link from "next/link";
import { CoverImage } from "@/components/CoverImage";
import { FavoriteHeart } from "@/components/FavoriteHeart";
import type { Entry } from "@/lib/content";
import { secondName } from "@/lib/retold";
import { ageLabel, genreLabel, readingLabel } from "@/lib/format";
import { readingLevelInfo } from "@/lib/reading-level";
import { moodLabel } from "@/lib/mood";
import { isAdult } from "@/lib/tiers";
import { INTENSITY_LABEL, WARNING_LABEL } from "@/lib/warnings";

/**
 * `seriesTitle` is optional because series membership is: on a shelf that holds both,
 * the caller passes the series title for an episode and nothing for a standalone story.
 */
export function StoryCard({
  entry,
  seriesTitle,
  offpage = false,
  level = 3,
  stamp,
}: {
  entry: Entry;
  seriesTitle?: string;
  /** Set by the wall for cards beyond the current page or filtered out: they stay in
      the DOM (hidden) so no-JS readers and link checks see the whole library. */
  offpage?: boolean;
  /**
   * The card title's heading level. 3 under a section heading ("Every story"), 2 on a
   * page whose only other heading is the h1 and whose cards *are* the page — a theme,
   * a reading-time shelf, a writer's collection. Without this the outline jumped
   * h1 → h3 on those pages (verify-build checks for exactly that).
   */
  level?: 2 | 3;
  /** Optional line under the summary — the fresh rail's relative publish stamp (A3). */
  stamp?: React.ReactNode;
}) {
  const Title = level === 2 ? "h2" : "h3";
  /*
   * Built from what is actually known, so a standalone story cannot pick up a series
   * label it has no right to. The old code did the opposite — `seriesTitle ?? "Series"`
   * printed the word "Series" on every standalone card, which promised a series with no
   * name and a part that never arrives (ADR-0004).
   *
   * The genre rides on the card because it is the classification a reader chooses on —
   * "something spooky" is a request — and it is the one the story's address names
   * (site/lib/urls.ts), so the shelf a reader taps and the word on the card agree.
   */
  /*
   * Meta as chips (issue #208): the first genre gets the accent-quiet chip because
   * "something spooky" is a request, the reading time gets the outlined chip because
   * it is the number a parent decides on, and the shelf line (series or "Retold
   * classic") stays a plain line above them. The age keeps its place beside the title.
   */
  const shelfLine = [
    entry.kind === "classic" ? "Retold classic" : seriesTitle,
    seriesTitle && entry.seriesOrder ? `Part ${entry.seriesOrder}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    /*
     * An article, not an anchor (ADR-0009). The card used to be one big <a>, so its
     * accessible name was the cover alt, the meta line, the title, the age and the whole
     * summary — a paragraph per link. The title is the link now, and its ::after overlay
     * (globals.css) makes the rest of the card clickable without joining the link name.
     *
     * The cover stays outside the anchor on purpose. D10 makes `coverAlt` the only
     * description of a generated illustration a screen reader gets; alt="" — the audit's
     * suggestion — would have deleted it to shorten a name that is already short.
     */
    <article className={`card${offpage ? " card--offpage" : ""}`} data-wt-slug={entry.slug}>
      <span className="card__cover">
        {/* A card is drawn between 8.5rem and 12rem wide, depending on the grid it is in. */}
        <CoverImage entry={entry} sizes="(min-width: 40rem) 12rem, 45vw" />
        {/* The read marker (ADR-0016 A4): hidden server-side, lit by the GuestState
            island once the story is in wt:read. Pure decoration, hence aria-hidden. */}
        <span className="card__read" aria-hidden="true">
          ✓
        </span>
      </span>
      <p className="card__meta">
        {shelfLine ? <span className="card__shelf">{shelfLine}</span> : null}
        <span className="chip-mini chip-mini--genre">{genreLabel(entry.genres[0])}</span>
        {entry.moods[0] ? <span className="chip-mini chip-mini--mood">{moodLabel(entry.moods[0])}</span> : null}
        <span className="chip-mini chip-mini--time">{readingLabel(entry.readingTime)}</span>
        <span
          className="chip-mini chip-mini--level"
          title={readingLevelInfo(entry.readingLevel).summary}
        >
          {readingLevelInfo(entry.readingLevel).label}
        </span>
        {/*
         * The gated-tier signals (ADR-0018), compact. They render only for adult
         * entries — which only appear on adult pages, so a kids page never carries
         * adult metadata ("the no-link rule's cousin"). An entry without the fields
         * (a kids story) renders nothing, not an empty chip.
         */}
        {isAdult(entry.ageTier) && entry.intensity ? (
          <span className="chip-mini chip-mini--intensity">{INTENSITY_LABEL[entry.intensity]}</span>
        ) : null}
      </p>
      {isAdult(entry.ageTier) && entry.warnings && entry.warnings.length > 0 ? (
        <p className="card__warnings">{entry.warnings.map((warning) => WARNING_LABEL[warning]).join(" · ")}</p>
      ) : null}
      <div className="card__head">
        <Title className="card__title">
          <Link className="card__link" href={entry.url}>
            {entry.title}
          </Link>
        </Title>
        {/* The age sits beside the title because it is what a reader chooses on. It is
            outside the heading so the link name stays the title and nothing else. The
            heart (ADR-0016 A1) rides with it as one group, so the head keeps its two-cell
            shape and the ::after overlay of the title link never swallows the button. */}
        <span className="card__aside">
          <span className="card__age">{ageLabel(entry.ageTier)}</span>
          <FavoriteHeart slug={entry.slug} title={entry.title} />
        </span>
      </div>
      <p className="card__summary">{entry.summary}</p>
      {/*
        * The second name of a retold classic: the tale a reader (or a parent) may know it
        * by. The audit's finding — "The Lamp in the Hill is Aladdin, and nothing says so" —
        * was already answered on the story page and in the metadata; the card is where a
        * reader is choosing, so it belongs here too. Outside the anchor, so the link name
        * stays the retold title; and secondName keeps a classic that carries the tale's
        * own title from saying it under itself.
        */}
      {secondName(entry) ? (
        <p className="card__source">Retold from {secondName(entry)}</p>
      ) : null}
      {stamp ? <p className="card__stamp-line">{stamp}</p> : null}
    </article>
  );
}

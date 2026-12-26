import type { Metadata } from "next";
import Link from "next/link";
import { ContinueReading } from "@/components/ContinueReading";
import { JsonLd } from "@/components/JsonLd";
import { CoverImage } from "@/components/CoverImage";
import { PublishedStamp } from "@/components/PublishedStamp";
import { StoryCard } from "@/components/StoryCard";
import { NightStoryCard } from "@/components/StoryOfNight";
import { genreShelvesAt, kidsLibrary } from "@/lib/browse";
import {
  buildTimeIso,
  getFeaturedEntry,
  getKidsClassics,
  getKidsEntries,
  getKidsSeries,
  getKidsThemes,
  getNewThisWeek,
} from "@/lib/content";
import { ageLabel, readingLabel } from "@/lib/format";
import { storyOfTheNight, toNightStory } from "@/lib/night";
import { READING_PATHS, entriesForPath } from "@/lib/paths";
import { DEFAULT_TIER } from "@/lib/tiers";
import { websiteJsonLd } from "@/lib/jsonld";
import { SITE, ogImagePath } from "@/lib/site";

/*
 * One line, everywhere (ADR-0009). The brand line is general because the library will not
 * stay children's-only; the audience promise lives on the shelf ("Ages 8-12" beside the
 * featured story) rather than in the title. `absolute` because the layout's title template
 * would append the brand a second time otherwise (issue #111).
 *
 * The social card is the featured story's 1200x630 OG image: the homepage had none, so a
 * shared link showed no picture at all. `generateMetadata` rather than a constant because
 * the featured story is the first children's entry and changes with every publish.
 */
const HOME_TITLE = SITE.tagline + " · " + SITE.name;

export function generateMetadata(): Metadata {
  const featured = getKidsEntries()[0];
  return {
    title: { absolute: HOME_TITLE },
    description: SITE.description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      title: HOME_TITLE,
      description: SITE.description,
      url: "/",
      images: featured
        ? [{ url: ogImagePath(featured.slug), width: 1200, height: 630, alt: featured.coverAlt }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: HOME_TITLE,
      description: SITE.description,
      images: featured ? [{ url: ogImagePath(featured.slug), alt: featured.coverAlt }] : undefined,
    },
  };
}

export default function HomePage() {
  const entries = getKidsEntries();
  const featured = entries[0];
  /*
   * The Story of the Week (ADR-0016 A6) is the index's deterministic pick, not the
   * newest story: it rotates through the children's library so the homepage offers a
   * different answer every week without anybody choosing one.
   */
  const sotw = getFeaturedEntry();
  const nightDate = buildTimeIso().slice(0, 10);
  const nightPick = storyOfTheNight(entries, nightDate);
  /* Freshness (A3): what the last seven days of runs added, at build time. */
  const fresh = getNewThisWeek();
  const freshSlugs = new Set(fresh.map((entry) => entry.slug));
  const latest = entries.filter((entry) => entry.slug !== featured?.slug && !freshSlugs.has(entry.slug)).slice(0, 4);
  const stories = kidsLibrary().stories;
  const classics = getKidsClassics();
  /* The genres with something on them, fullest first — the site's own classification. */
  const genres = genreShelvesAt(DEFAULT_TIER);
  // Keep the classics shelf from repeating what the latest row already shows.
  const shownSlugs = new Set([...fresh, ...latest].map((entry) => entry.slug));
  const shelfClassics = classics.filter((entry) => !shownSlugs.has(entry.slug)).slice(0, 4);
  const series = getKidsSeries();
  const themes = getKidsThemes();
  /*
   * Undefined for a standalone story, which is the ordinary case rather than a gap: the
   * featured line then says "Latest story" and nothing pretends otherwise (ADR-0004).
   */
  const featuredHub = series.find((hub) => hub.slug === featured?.series);
  const paths = READING_PATHS.map((path) => ({ path, entries: entriesForPath(path, entries) }))
    .filter(({ entries: pathEntries }) => pathEntries.length > 0)
    .slice(0, 3);

  return (
    <>
      <JsonLd data={websiteJsonLd()} />

      {featured ? (
        /*
         * The bedtime hero band (issue #208): one accent surface, one ember CTA, and
         * the same facts the featured section carried — title link, reading time,
         * byline. It sits outside .page so the band runs edge to edge; its inner .page
         * keeps the copy aligned with the shelves below.
         */
        <section className="hero-band" aria-labelledby="featured-title">
          <div className="page hero-band__grid">
            <div>
              <p className="eyebrow">
                {[
                  featured.kind === "classic" ? "Latest classic" : (featuredHub?.title ?? "Latest story"),
                  ageLabel(featured.ageTier),
                ].join(" · ")}
              </p>
              <h1 className="hero-band__title" id="featured-title">
                A story for tonight, in about ten minutes.
              </h1>
              <p className="hero-band__summary">{featured.summary}</p>
              <p className="featured__meta" style={{ marginBlockStart: "var(--space-xs)" }}>
                <Link href={featured.url}>{featured.title}</Link> · {readingLabel(featured.readingTime)} ·{" "}
                {featured.byline}
              </p>
              <div className="actions">
                <Link className="btn btn--ember" href={featured.url}>
                  Read “{featured.title}” ({featured.readingTime} min)
                </Link>
                <Link className="btn btn--quiet" href="/browse/">
                  Browse all stories
                </Link>
              </div>
              {/* The quick picker answers the bedtime question without a genre guess
                  (ADR-0009). Each link is the wall with the matching filter already on. */}
              <nav className="picker" aria-label="Find a story quickly">
                <Link href="/browse/?time=short">Under 10 minutes</Link>
                <Link href="/browse/?theme=home">Cozy</Link>
                <Link href="/browse/?genre=funny">Funny</Link>
                <Link href="/browse/?genre=spooky">A little spooky</Link>
                <Link href="/themes/night/">Night stories</Link>
              </nav>
              {/* The cadence line (ADR-0016 A3): the survey's cheapest return hook —
                  the promise that the shelf will be different tomorrow. */}
              <p className="hero-band__cadence">New stories land five times a day.</p>
            </div>
            <div className="hero-band__cover">
              {/* The band's largest paint: eager, high priority, at most 17rem wide. */}
              <CoverImage entry={featured} sizes="(min-width: 48rem) 17rem, 60vw" priority />
            </div>
          </div>
        </section>
      ) : null}

      <div className="page">
        {!featured ? (
          <section className="section" aria-labelledby="empty-title">
            <h1 className="lede" id="empty-title">
              Stories to read aloud, or read alone
            </h1>
            <p className="lede__note">
              Stories you can read in one sitting, written to be read aloud. The first ones are being
              written now; each is checked by a model, and no person reads it, before it goes up.
            </p>
            <div className="actions">
              <Link className="btn" href="/about/">
                How we make stories
              </Link>
              <Link className="btn btn--quiet" href="/sources/">
                Where the classics come from
              </Link>
            </div>
          </section>
        ) : null}

        {sotw ? (
          /*
           * The Story of the Week (ADR-0016 A6): one pick, rotated by the index build,
           * read by the homepage and the parent digest alike. Quieter than the hero —
           * it is an invitation, not the front door.
           */
          <section className="sotw" aria-labelledby="sotw-heading">
            <div className="sotw__copy">
              <p className="eyebrow">Story of the week</p>
              <h2 className="sotw__title" id="sotw-heading">
                <Link href={sotw.url}>{sotw.title}</Link>
              </h2>
              <p className="sotw__summary">{sotw.summary}</p>
              <p className="featured__meta">
                {readingLabel(sotw.readingTime)} · {sotw.byline}
              </p>
              <Link className="btn btn--quiet" href={sotw.url}>
                Read “{sotw.title}”
              </Link>
            </div>
            <div className="sotw__cover">
              <CoverImage entry={sotw} sizes="(min-width: 48rem) 13rem, 60vw" />
            </div>
          </section>
        ) : null}

        <ContinueReading
          entries={entries.slice(0, 12).map((entry) => ({
            slug: entry.slug,
            title: entry.title,
            url: entry.url,
            cover: entry.cover,
            coverAlt: entry.coverAlt,
            readingTime: entry.readingTime,
          }))}
        />

      {nightPick ? <NightStoryCard initialPick={toNightStory(nightPick)} initialDate={nightDate} /> : null}

      {paths.length > 0 ? (
        <section className="section section--tight" aria-labelledby="paths-heading">
          <div className="section__head">
            <h2 className="section__title" id="paths-heading">
              Reading paths
            </h2>
            <Link className="section__link" href="/paths/">
              All reading paths
            </Link>
          </div>
          <ul className="entry-list">
            {paths.map(({ path, entries: pathEntries }) => (
              <li className="entry-list__item" key={path.slug}>
                <Link className="entry-list__link" href={"/paths/" + path.slug + "/"}>
                  <span className="entry-list__meta">
                    {pathEntries.length} {pathEntries.length === 1 ? "story" : "stories"}
                  </span>
                  <span className="entry-list__title">{path.title}</span>
                  <span className="entry-list__summary">{path.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {fresh.length > 0 ? (
        /*
         * The fresh rail (ADR-0016 A3): everything the last seven days of runs added,
         * with the relative stamp computed client-side from the build stamp. Latest
         * stories below deliberately skips these — one story, one shelf.
         */
        <section className="section" aria-labelledby="fresh-heading">
          <div className="section__head">
            <h2 className="section__title" id="fresh-heading">
              New this week
            </h2>
            <span className="section__note">new stories every day</span>
          </div>
          <div className="rail">
            {fresh.slice(0, 8).map((entry) => (
              <StoryCard
                key={entry.slug}
                entry={entry}
                seriesTitle={series.find((hub) => hub.slug === entry.series)?.title}
                stamp={<PublishedStamp publishedAt={entry.publishedAt} buildTime={buildTimeIso()} />}
              />
            ))}
          </div>
        </section>
      ) : null}

      {latest.length > 0 ? (
        <section className="section" aria-labelledby="latest-heading">
          <div className="section__head">
            <h2 className="section__title" id="latest-heading">
              Latest stories
            </h2>
            <Link className="section__link" href="/browse/">
              All stories
            </Link>
          </div>
          <div className="rail">
            {latest.map((entry) => (
              <StoryCard
                key={entry.slug}
                entry={entry}
                seriesTitle={series.find((hub) => hub.slug === entry.series)?.title}
              />
            ))}
          </div>
        </section>
      ) : null}

      {genres.length > 0 ? (
        <section className="section section--tight" aria-labelledby="genres-heading">
          <div className="section__head">
            <h2 className="section__title" id="genres-heading">
              By genre
            </h2>
            <Link className="section__link" href="/browse/#genres">
              All genres
            </Link>
          </div>
          <ul className="tags">
            {genres.map((shelf) => (
              <li key={shelf.genre}>
                <Link className="tag" href={shelf.href}>
                  {shelf.label}
                  <span className="tag__count">
                    {shelf.count}
                    <span className="visually-hidden"> {shelf.count === 1 ? "story" : "stories"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {series.length > 0 ? (
        <section className="section section--tight" aria-labelledby="series-heading">
          <div className="section__head">
            <h2 className="section__title" id="series-heading">
              Series
            </h2>
            <Link className="section__link" href="/series/">
              All series
            </Link>
          </div>
          <ul className="entry-list">
            {series.slice(0, 4).map((hub) => (
              <li className="entry-list__item" key={hub.slug}>
                <Link className="entry-list__link" href={hub.url}>
                  <span className="entry-list__meta">
                    {hub.episodes.length === 1 ? "1 part" : hub.episodes.length + " parts"}
                  </span>
                  <span className="entry-list__title">{hub.title}</span>
                  <span className="entry-list__summary">{hub.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {shelfClassics.length > 0 && stories.length > 0 ? (
        <section className="section section--tight" aria-labelledby="classics-heading">
          <div className="section__head">
            <h2 className="section__title" id="classics-heading">
              Classics, retold
            </h2>
            <Link className="section__link" href="/classics/">
              All classics
            </Link>
          </div>
          <div className="grid">
            {shelfClassics.map((entry) => (
              <StoryCard key={entry.slug} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}

      {themes.length > 0 ? (
        <section className="section section--tight" aria-labelledby="themes-heading">
          <div className="section__head">
            <h2 className="section__title" id="themes-heading">
              By theme
            </h2>
            <Link className="section__link" href="/themes/">
              All themes
            </Link>
          </div>
          <ul className="tags">
            {themes.map((hub) => (
              <li key={hub.slug}>
                <Link className="tag" href={hub.url}>
                  {hub.title}
                  <span className="tag__count">
                    {hub.entries.length}
                    <span className="visually-hidden">
                      {" "}
                      {hub.entries.length === 1 ? "story" : "stories"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CoverImage } from "@/components/CoverImage";
import { JsonLd } from "@/components/JsonLd";
import { buildTimeIso, getKidsEntries } from "@/lib/content";
import { formatDate, readingLabel } from "@/lib/format";
import { breadcrumbJsonLd, type Crumb } from "@/lib/jsonld";
import { readingLevelInfo } from "@/lib/reading-level";
import { nightArchiveDates, storyOfTheNight } from "@/lib/night";

export const dynamicParams = false;

function archiveContext() {
  const today = buildTimeIso().slice(0, 10);
  const dates = nightArchiveDates(today);
  return { today, dates };
}

export function generateStaticParams() {
  return archiveContext().dates.map((date) => ({ date }));
}

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params;
  const { dates } = archiveContext();
  if (!dates.includes(date)) return {};
  const pick = storyOfTheNight(getKidsEntries(), date);
  return {
    title: `Story of the night for ${formatDate(date)}`,
    description: `Story of the night for ${formatDate(date)}: ${pick?.summary ?? "a bedtime story picked for this date."}`,
    alternates: { canonical: `/tonight/${date}/` },
  };
}

export default async function NightDatePage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const { dates } = archiveContext();
  const index = dates.indexOf(date);
  if (index === -1) notFound();
  const pick = storyOfTheNight(getKidsEntries(), date);
  const newer = index > 0 ? dates[index - 1] : undefined;
  const older = index < dates.length - 1 ? dates[index + 1] : undefined;
  const label = pick ? pick.title : "Tonight";
  const level = pick ? readingLevelInfo(pick.readingLevel) : undefined;
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Tonight", path: "/tonight/" },
    { name: "Archive", path: "/tonight/archive/" },
    { name: formatDate(date), path: `/tonight/${date}/` },
  ];

  return (
    <div className="page">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <section className="section section--tight">
        <Breadcrumbs crumbs={crumbs} />
        <p className="eyebrow" style={{ marginBlockStart: "var(--space-sm)" }}>
          Story of the night · {formatDate(date)}
        </p>
        <h1 className="lede">Story of the night</h1>
        <p className="lede__note">A pick from the children’s library for {formatDate(date)}.</p>
      </section>

      {pick ? (
        <section className="night-pick" aria-labelledby="night-pick-heading">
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
              {level ? ` · ${level.label} (estimate)` : ""}
            </p>
            <div className="actions">
              <Link className="btn btn--ember" href={pick.url}>
                Read “{label}”
              </Link>
              <Link className="btn btn--quiet" href="/tonight/">
                Tonight’s routine
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <p className="empty">Stories appear as they are published.</p>
      )}

      <nav className="night-pager" aria-label="Nearby nights">
        {newer ? (
          <Link className="btn btn--quiet" href={`/tonight/${newer}/`}>
            Newer night
          </Link>
        ) : (
          <span />
        )}
        {older ? (
          <Link className="btn btn--quiet" href={`/tonight/${older}/`}>
            Older night
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <nav className="night-links" aria-label="More nights">
        <Link className="btn btn--quiet" href="/tonight/archive/">
          All recent nights
        </Link>
        <Link className="btn btn--quiet" href="/tonight/calendar/">
          Seasonal calendars
        </Link>
      </nav>
    </div>
  );
}

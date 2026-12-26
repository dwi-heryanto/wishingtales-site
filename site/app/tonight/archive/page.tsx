import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { buildTimeIso, getKidsEntries } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { breadcrumbJsonLd, type Crumb } from "@/lib/jsonld";
import { nightArchiveDates, storyOfTheNight } from "@/lib/night";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Story of the Night archive",
  description:
    "The last thirty nights of WishingTales bedtime stories: one deterministic pick for each date, kept as a static archive.",
  alternates: { canonical: "/tonight/archive/" },
};

export default function NightArchivePage() {
  const today = buildTimeIso().slice(0, 10);
  const dates = nightArchiveDates(today);
  const entries = getKidsEntries();
  const picks = dates.flatMap((date) => {
    const pick = storyOfTheNight(entries, date);
    return pick ? [{ date, pick }] : [];
  });

  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Tonight", path: "/tonight/" },
    { name: "Archive", path: "/tonight/archive/" },
  ];

  return (
    <div className="page">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <section className="section section--tight">
        <Breadcrumbs crumbs={crumbs} />
        <p className="eyebrow" style={{ marginBlockStart: "var(--space-sm)" }}>
          Story of the night
        </p>
        <h1 className="lede">Recent nights</h1>
        <p className="lede__note">
          Thirty dates around today, newest first, each with the story the nightly pick chose.
          As the library grows, a date’s pick can change; the date itself stays.
        </p>
      </section>

      {picks.length > 0 ? (
        <ol className="night-list">
          {picks.map(({ date, pick }) => (
            <li key={date} className="night-list__item">
              <span className="night-list__date">{formatDate(date)}</span>
              <div>
                <h2 className="night-list__title">
                  <Link href={`/tonight/${date}/`}>{pick.title}</Link>
                </h2>
                <p className="night-list__summary">{pick.summary}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">Stories appear as they are published.</p>
      )}

      <nav className="night-links" aria-label="More nights">
        <Link className="btn btn--quiet" href="/tonight/">
          Tonight’s story
        </Link>
        <Link className="btn btn--quiet" href="/tonight/calendar/">
          Seasonal calendars
        </Link>
      </nav>
    </div>
  );
}

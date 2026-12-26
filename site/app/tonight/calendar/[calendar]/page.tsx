import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { buildTimeIso, getKidsEntries } from "@/lib/content";
import { formatDate, readingLabel } from "@/lib/format";
import { breadcrumbJsonLd, type Crumb } from "@/lib/jsonld";
import { nightCalendars, storyOfTheNight } from "@/lib/night";

export const dynamicParams = false;

function buildYear(): number {
  return Number(buildTimeIso().slice(0, 4));
}

function calendarAt(slug: string) {
  return nightCalendars(buildYear()).find((calendar) => calendar.slug === slug);
}

export function generateStaticParams() {
  return nightCalendars(buildYear()).map((calendar) => ({ calendar: calendar.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ calendar: string }> }): Promise<Metadata> {
  const { calendar: slug } = await params;
  const calendar = calendarAt(slug);
  if (!calendar) return {};
  return {
    title: calendar.title,
    description: `${calendar.summary} ${calendar.dates.length} fixed nights for ${buildYear()}, each with a story picked from the children’s library.`,
    alternates: { canonical: `/tonight/calendar/${calendar.slug}/` },
  };
}

export default async function NightCalendarPage({ params }: { params: Promise<{ calendar: string }> }) {
  const { calendar: slug } = await params;
  const calendar = calendarAt(slug);
  if (!calendar) notFound();
  const entries = getKidsEntries();
  const picks = calendar.dates.flatMap((date) => {
    const pick = storyOfTheNight(entries, date);
    return pick ? [{ date, pick }] : [];
  });
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Tonight", path: "/tonight/" },
    { name: "Calendars", path: "/tonight/calendar/" },
    { name: calendar.title, path: `/tonight/calendar/${calendar.slug}/` },
  ];

  return (
    <div className="page">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <section className="section section--tight">
        <Breadcrumbs crumbs={crumbs} />
        <p className="eyebrow" style={{ marginBlockStart: "var(--space-sm)" }}>
          {calendar.eyebrow} · {buildYear()}
        </p>
        <h1 className="lede">{calendar.title}</h1>
        <p className="lede__note">{calendar.body}</p>
      </section>

      {picks.length > 0 ? (
        <ol className="night-list">
          {picks.map(({ date, pick }) => (
            <li key={date} className="night-list__item">
              <span className="night-list__date">{formatDate(date)}</span>
              <div>
                <h2 className="night-list__title">
                  <Link href={pick.url}>{pick.title}</Link>
                </h2>
                <p className="night-list__summary">{pick.summary}</p>
                <p className="night-list__meta">{readingLabel(pick.readingTime)}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">Stories appear as they are published.</p>
      )}

      <nav className="night-links" aria-label="More nights">
        <Link className="btn btn--quiet" href="/tonight/calendar/">
          All calendars
        </Link>
        <Link className="btn btn--quiet" href="/tonight/archive/">
          Recent nights
        </Link>
      </nav>
    </div>
  );
}

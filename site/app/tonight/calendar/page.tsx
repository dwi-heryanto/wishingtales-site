import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { buildTimeIso } from "@/lib/content";
import { breadcrumbJsonLd, type Crumb } from "@/lib/jsonld";
import { nightCalendars } from "@/lib/night";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Seasonal reading calendars",
  description:
    "Seasonal story calendars from WishingTales: a December countdown and summer nights, each with a fixed story for every date.",
  alternates: { canonical: "/tonight/calendar/" },
};

export default function NightCalendarIndexPage() {
  const year = Number(buildTimeIso().slice(0, 4));
  const calendars = nightCalendars(year);
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Tonight", path: "/tonight/" },
    { name: "Calendars", path: "/tonight/calendar/" },
  ];

  return (
    <div className="page">
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <section className="section section--tight">
        <Breadcrumbs crumbs={crumbs} />
        <p className="eyebrow" style={{ marginBlockStart: "var(--space-sm)" }}>
          Story of the night · {year}
        </p>
        <h1 className="lede">Seasonal reading calendars</h1>
        <p className="lede__note">
          Fixed calendars for the reading year: every date has one children’s story picked by
          the same deterministic rule as the nightly pick. Print one out, or follow along on a
          phone.
        </p>
      </section>

      <ol className="night-list">
        {calendars.map((calendar) => (
          <li key={calendar.slug} className="night-list__item">
            <span className="night-list__date">{calendar.dates.length} nights</span>
            <div>
              <h2 className="night-list__title">
                <Link href={`/tonight/calendar/${calendar.slug}/`}>{calendar.title}</Link>
              </h2>
              <p className="night-list__summary">{calendar.summary}</p>
            </div>
          </li>
        ))}
      </ol>

      <nav className="night-links" aria-label="More nights">
        <Link className="btn btn--quiet" href="/tonight/">
          Tonight’s story
        </Link>
        <Link className="btn btn--quiet" href="/tonight/archive/">
          Recent nights
        </Link>
      </nav>
    </div>
  );
}

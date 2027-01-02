import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverImage } from "@/components/CoverImage";
import { ApplyPersonalization, PersonalizeDedication } from "@/components/Personalize";
import { PrintButton } from "@/components/PrintButton";
import { activityPath, bookletFileName } from "@/lib/booklet";
import { getKidsEntries } from "@/lib/content";
import { ageLabel, formatDate, genreLabel, readingLabel } from "@/lib/format";
import { StoryProse } from "@/lib/markdown";

export const dynamicParams = false;

function entryAt(slug: string) {
  return getKidsEntries().find((entry) => entry.slug === slug);
}

export function generateStaticParams() {
  return getKidsEntries().map((entry) => ({ slug: entry.slug }));
}

function yearLabel(year: number | undefined): string {
  if (year === undefined) return "unknown";
  return year < 0 ? `${-year} BCE` : String(year);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const entry = entryAt(slug);
  if (!entry) return {};
  return {
    title: "Story booklet: " + entry.title,
    description: `Read “${entry.title}” as a clean printable story booklet or download the EPUB for an e-reader. ${entry.summary}`,
    alternates: { canonical: "/booklets/" + entry.slug + "/" },
    robots: { index: false, follow: true },
  };
}

export default async function BookletRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = entryAt(slug);
  if (!entry) notFound();

  return (
    <div className="page print-page booklet">
      <ApplyPersonalization />
      <div className="print-page__bar">
        <Link className="print-page__back" href={entry.url}>
          ← Back to the story
        </Link>
        <div className="print-page__actions">
          <Link className="btn btn--quiet" href={activityPath(entry.slug)}>
            Activity pack
          </Link>
          <a className="btn" href={bookletFileName(entry.slug)} download>
            Download EPUB
          </a>
          <PrintButton label="Print / save as PDF" />
        </div>
      </div>

      <header className="print-page__head booklet__head">
        <div className="print-page__cover">
          <CoverImage entry={entry} sizes="(min-width: 48rem) 10rem, 38vw" priority />
        </div>
        <div>
          <p className="eyebrow">
            {entry.kind === "classic" ? "Retold classic" : "Story booklet"} · {genreLabel(entry.genres[0])} ·{" "}
            {ageLabel(entry.ageTier)}
          </p>
          <h1 className="lede">{entry.title}</h1>
          <p className="print-page__summary">{entry.summary}</p>
          <PersonalizeDedication />
          <p className="print-page__meta">
            {entry.byline} · {formatDate(entry.publishedAt)} · {readingLabel(entry.readingTime)}
          </p>
        </div>
      </header>

      <article className="booklet__body">
        <StoryProse markdown={entry.body} dropcap={false} />
      </article>

      {entry.provenance ? (
        <section className="booklet__provenance" aria-labelledby="booklet-provenance-heading">
          <h2 id="booklet-provenance-heading">Where this story comes from</h2>
          <p>
            Retold from {entry.provenance.source} by {entry.provenance.author} (d.{" "}
            {yearLabel(entry.provenance.deathYear)}), first published{" "}
            {yearLabel(entry.provenance.firstPublished)}. Edition used: {entry.provenance.edition}.
          </p>
          <p>Public domain because {entry.provenance.pdBasis}. This is a retelling in new words, not a copy of the original.</p>
        </section>
      ) : null}

      <footer className="booklet__footer">
        <p>
          From WishingTales · wishingtales.tech{entry.url} · Written with an AI writing tool and checked
          automatically before publishing.
        </p>
        <p className="print-page__hint">
          The downloaded EPUB works in Apple Books, Kobo, Google Play Books, Calibre and other e-readers.
        </p>
      </footer>
    </div>
  );
}

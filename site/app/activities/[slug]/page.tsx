import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverImage } from "@/components/CoverImage";
import { PersonalizeName } from "@/components/Personalize";
import { PrintButton } from "@/components/PrintButton";
import { WordSearch } from "@/components/WordSearch";
import { activityPackFor } from "@/lib/activity";
import { bookletPath } from "@/lib/booklet";
import { getKidsEntries } from "@/lib/content";
import { ageLabel, genreLabel, readingLabel } from "@/lib/format";

export const dynamicParams = false;

function entryAt(slug: string) {
  return getKidsEntries().find((entry) => entry.slug === slug);
}

export function generateStaticParams() {
  return getKidsEntries().map((entry) => ({ slug: entry.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const entry = entryAt(slug);
  if (!entry) return {};
  return {
    title: "Activity pack: " + entry.title,
    description: `Printable activity pack for “${entry.title}”: a word search, story words, discussion prompts, a drawing frame and a reading certificate.`,
    alternates: { canonical: "/activities/" + entry.slug + "/" },
    robots: { index: false, follow: true },
  };
}

export default async function ActivityRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const entry = entryAt(slug);
  if (!entry) notFound();
  const pack = activityPackFor(entry);

  return (
    <div className="page print-page activity-pack">
      <div className="print-page__bar">
        <Link className="print-page__back" href={entry.url}>
          ← Back to the story
        </Link>
        <div className="print-page__actions">
          <Link className="btn btn--quiet" href={bookletPath(entry.slug)}>
            Story booklet
          </Link>
          <PrintButton label="Print activity pack" />
        </div>
      </div>

      <header className="print-page__head">
        <div className="print-page__cover">
          <CoverImage entry={entry} sizes="(min-width: 48rem) 9rem, 36vw" priority />
        </div>
        <div>
          <p className="eyebrow">
            Activity pack · {genreLabel(entry.genres[0])} · {ageLabel(entry.ageTier)}
          </p>
          <h1 className="lede">{entry.title}</h1>
          <p className="print-page__summary">{entry.summary}</p>
          <p className="print-page__meta">
            <span>{readingLabel(entry.readingTime)}</span>
            <span>
              Name: <PersonalizeName fallback="____________________" />
            </span>
            <span>Date: ____________</span>
          </p>
        </div>
      </header>

      <section className="print-section" aria-labelledby="word-search-heading">
        <h2 id="word-search-heading">Word search</h2>
        <p className="print-section__note">
          Find these words from the story. Words go across, down and diagonally.
        </p>
        <WordSearch search={pack.search} />
      </section>

      <section className="print-section" aria-labelledby="talk-heading">
        <h2 id="talk-heading">Talk about the story</h2>
        <ol className="activity-prompts">
          {pack.prompts.map((prompt) => (
            <li key={prompt}>{prompt}</li>
          ))}
        </ol>
      </section>

      <section className="print-section" aria-labelledby="draw-heading">
        <h2 id="draw-heading">Draw your favourite scene</h2>
        <div className="print-frame" role="img" aria-label="Blank drawing frame for a favourite scene">
          <span aria-hidden="true">Draw here</span>
        </div>
      </section>

      <section className="print-section print-certificate" aria-labelledby="certificate-heading">
        <h2 id="certificate-heading">Reading certificate</h2>
        <p>
          This certifies that <PersonalizeName fallback="________________" /> finished reading{" "}
          <strong>“{entry.title}”</strong>.
        </p>
        <p className="print-sign">Signed: ________________________ · Date: ______________</p>
      </section>

      <noscript>
        <p className="print-page__hint">Use your browser’s Print command to print this activity pack.</p>
      </noscript>
    </div>
  );
}

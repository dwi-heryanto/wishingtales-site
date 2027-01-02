import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { CoverImage } from "@/components/CoverImage";
import { getKidsEntries } from "@/lib/content";
import { readingLabel } from "@/lib/format";
import { collectionJsonLd } from "@/lib/jsonld";
import { READING_PATHS, entriesForPath } from "@/lib/paths";

export const metadata: Metadata = {
  title: "Reading paths",
  description:
    "Short, ordered routes through WishingTales: a series from the beginning, a cozy evening, gentle scares, and classics retold.",
  alternates: { canonical: "/paths/" },
};

export default function PathsIndex() {
  const kids = getKidsEntries();
  const paths = READING_PATHS.map((path) => ({ path, entries: entriesForPath(path, kids) })).filter(
    ({ entries }) => entries.length > 0,
  );
  const allEntries = paths.flatMap(({ entries }) => entries);

  return (
    <div className="page">
      <JsonLd
        data={collectionJsonLd({
          name: "Reading paths",
          description: "Ordered routes through the WishingTales library.",
          path: "/paths/",
          entries: allEntries,
        })}
      />
      <section className="section">
        <p className="eyebrow">Reading paths</p>
        <h1 className="lede">Where to start, and where to go next.</h1>
        <p className="lede__note">
          A path is a short, ordered list of stories with a reason to read them together: a
          series from Part 1, a run of cozy evenings, or a handful of classics. Check each
          story off as you go; progress stays in this browser.
        </p>
      </section>

      <section className="section section--tight" aria-label="All reading paths">
        <div className="path-grid">
          {paths.map(({ path, entries }) => {
            const minutes = entries.map((entry) => entry.readingTime);
            const low = Math.min(...minutes);
            const high = Math.max(...minutes);
            return (
              <article className="path-card" key={path.slug}>
                <div className="path-card__cover">
                  <CoverImage entry={entries[0]} sizes="(min-width: 48rem) 9rem, 30vw" />
                </div>
                <div className="path-card__copy">
                  <p className="eyebrow">{path.eyebrow}</p>
                  <h2 className="path-card__title">
                    <Link className="path-card__link" href={"/paths/" + path.slug + "/"}>
                      {path.title}
                    </Link>
                  </h2>
                  <p className="path-card__summary">{path.summary}</p>
                  <p className="path-card__meta">
                    {entries.length} {entries.length === 1 ? "story" : "stories"} ·{" "}
                    {low === high ? readingLabel(low) : `${low}–${high} min each`}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section section--tight">
        <p className="lede__note">
          Looking for something else? <Link href="/browse/">Browse every story</Link>, or find a
          series on the <Link href="/series/">series shelf</Link>.
        </p>
      </section>
    </div>
  );
}

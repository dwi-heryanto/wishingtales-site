import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { ReadingPathProgress, type PathStep } from "@/components/PathProgress";
import { getKidsEntries } from "@/lib/content";
import { genreLabel } from "@/lib/format";
import { breadcrumbJsonLd, collectionJsonLd, type Crumb } from "@/lib/jsonld";
import { READING_PATHS, entriesForPath, pathBySlug } from "@/lib/paths";

export const dynamicParams = false;

function pathAt(slug: string) {
  const path = pathBySlug(slug);
  if (!path) return undefined;
  const entries = entriesForPath(path, getKidsEntries());
  return entries.length > 0 ? { path, entries } : undefined;
}

export function generateStaticParams() {
  return READING_PATHS.filter((path) => pathAt(path.slug)).map((path) => ({ slug: path.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const found = pathAt(slug);
  if (!found) return {};
  return {
    title: found.path.title,
    description:
      found.path.summary +
      " A " +
      found.entries.length +
      "-story reading path for ages 8-12, with progress kept in your browser.",
    alternates: { canonical: "/paths/" + found.path.slug + "/" },
  };
}

function toStep(entry: ReturnType<typeof getKidsEntries>[number]): PathStep {
  return {
    slug: entry.slug,
    title: entry.title,
    url: entry.url,
    summary: entry.summary,
    cover: entry.cover,
    coverAlt: entry.coverAlt,
    readingTime: entry.readingTime,
    genre: genreLabel(entry.genres[0]),
  };
}

export default async function PathRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = pathAt(slug);
  if (!found) notFound();
  const { path, entries } = found;
  const steps = entries.map(toStep);
  const times = entries.map((entry) => entry.readingTime);
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const timeCopy =
    entries.length === 1
      ? `1 story, about ${minTime} ${minTime === 1 ? "minute" : "minutes"}.`
      : minTime === maxTime
        ? `${entries.length} stories, about ${minTime} ${minTime === 1 ? "minute" : "minutes"} each.`
        : `${entries.length} stories, about ${minTime}–${maxTime} minutes each.`;
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Reading paths", path: "/paths/" },
    { name: path.title, path: "/paths/" + path.slug + "/" },
  ];
  const others = READING_PATHS.map((candidate) => ({
    path: candidate,
    entries: entriesForPath(candidate, getKidsEntries()),
  })).filter((item) => item.path.slug !== path.slug && item.entries.length > 0);

  return (
    <div className="page">
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          collectionJsonLd({
            name: path.title,
            description: path.summary,
            path: "/paths/" + path.slug + "/",
            entries,
          }),
        ]}
      />
      <section className="section">
        <Breadcrumbs crumbs={crumbs} />
        <p className="eyebrow" style={{ marginBlockStart: "var(--space-sm)" }}>
          {path.eyebrow}
        </p>
        <h1 className="lede">{path.title}</h1>
        <p className="lede__note">{path.body}</p>
        <p className="shelf-facts">{timeCopy}</p>
      </section>

      <section className="section section--tight">
        <ReadingPathProgress pathSlug={path.slug} pathTitle={path.title} steps={steps} />
      </section>

      {others.length > 0 ? (
        <section className="section section--tight" aria-labelledby="other-paths">
          <h2 className="section__title" id="other-paths">
            More reading paths
          </h2>
          <ul className="entry-list">
            {others.map(({ path: other, entries: otherEntries }) => (
              <li className="entry-list__item" key={other.slug}>
                <Link className="entry-list__link" href={"/paths/" + other.slug + "/"}>
                  <span className="entry-list__meta">
                    {otherEntries.length} {otherEntries.length === 1 ? "story" : "stories"}
                  </span>
                  <span className="entry-list__title">{other.title}</span>
                  <span className="entry-list__summary">{other.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="shelf-facts" style={{ marginBlockStart: "var(--space-md)" }}>
            <Link href="/paths/">All reading paths</Link>
          </p>
        </section>
      ) : null}
    </div>
  );
}

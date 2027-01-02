import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink } from "@/components/ContactLink";
import { ProvenanceExplorer } from "@/components/ProvenanceExplorer";
import { getKidsClassics } from "@/lib/content";
import { provenanceItem, provenanceStats, yearLabel } from "@/lib/provenance";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Sources",
  description:
    "Where every retold classic on WishingTales comes from, with author, publication year, the edition used and the day it was checked.",
  alternates: { canonical: "/sources/" },
};

export default function SourcesPage() {
  /* The provenance page is a children's page like any other, so it lists the classics a
     child may be linked to and no others (ADR-0002). */
  const classics = getKidsClassics();
  const items = classics
    .map((entry) => provenanceItem(entry))
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const stats = provenanceStats(items);
  const eraParts = (
    [
      [stats.byEra["pre-1800"], "before 1800"],
      [stats.byEra["1800s"], "in the 1800s"],
      [stats.byEra["1900s"], "from 1900 to 1930"],
    ] as [number, string][]
  )
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`);
  const eraSummary =
    eraParts.length === 0
      ? ""
      : `: ${
          eraParts.length === 1
            ? eraParts[0]
            : eraParts.slice(0, -1).join(", ") + " and " + eraParts[eraParts.length - 1]
        }`;
  const publishedYears =
    stats.total === 1 || stats.earliest === stats.latest
      ? `first published in ${yearLabel(stats.earliest ?? undefined)}`
      : `first published between ${yearLabel(stats.earliest ?? undefined)} and ${yearLabel(stats.latest ?? undefined)}`;

  return (
    <div className="page doc">
      <h1>Sources</h1>
      <p>
        Everything under <Link href="/classics/">Classics</Link> is a retelling. We start from a
        story that is in the public domain, then write it again in new words for a reader of ten to
        twelve. We never reproduce the original text, so a retelling is not a substitute for the
        real thing; where we can, we point you at a free edition of the original.
      </p>

      {items.length === 0 ? (
        <p className="doc__note">
          No retellings have been published yet. When the first one goes up, its full provenance
          record appears here.
        </p>
      ) : (
        <>
          <p className="shelf-facts">
            {stats.total} {stats.total === 1 ? "classic" : "classics"} from {stats.authors}{" "}
            {stats.authors === 1 ? "author" : "authors"}, {publishedYears}
            {eraSummary}.
          </p>
          <ProvenanceExplorer items={items} />
        </>
      )}

      <h2>The rule we check against</h2>
      <p>
        A story qualifies only if it was first published in 1930 or earlier <em>and</em> its author
        died in 1955 or earlier. Both tests have to pass, because copyright terms differ between the
        United States, the European Union, and Indonesia, and we publish to all three at once.
      </p>
      <p>
        Editions come from sources that are themselves free to use, such as Project Gutenberg and
        Standard Ebooks. We do not take text from scans on the Internet Archive, whose terms limit
        their collections to scholarship and research.
      </p>

      <h2>Cover images</h2>
      <p>
        Cover illustrations are generated for {SITE.name} and are not taken from any published
        edition. They are not the work of the original illustrators, and they do not reproduce
        trademarked character designs.
      </p>

      <h2>Corrections</h2>
      <p>
        If a source record here is wrong, we want to know. Write to <ContactLink /> and we will fix
        it or pull the story.
      </p>
    </div>
  );
}

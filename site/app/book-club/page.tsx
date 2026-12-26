import type { Metadata } from "next";
import Link from "next/link";
import { CoverImage } from "@/components/CoverImage";
import { JsonLd } from "@/components/JsonLd";
import { bookClubPickForDate, resolveBookClubPicks, type ResolvedBookClubPick } from "@/lib/book-club";
import { activityPath } from "@/lib/booklet";
import { buildTimeIso, getKidsEntries } from "@/lib/content";
import { collectionJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: "Family book club",
  description:
    "A new story pick each week with five family discussion questions and one small activity. Free, no signup, no comments, and no child accounts.",
  alternates: { canonical: "/book-club/" },
};

function PickCard({ item }: { item: ResolvedBookClubPick }) {
  const { pick, entry } = item;
  return (
    <article className="book-club-card">
      <p className="eyebrow">Pick</p>
      <h3 className="book-club-card__title">
        <Link href={entry.url}>{entry.title}</Link>
      </h3>
      <p className="book-club-card__blurb">{pick.blurb}</p>
      <details className="book-club-card__details">
        <summary>Questions and activity</summary>
        <ol className="book-club-questions">
          {pick.questions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ol>
        <div className="book-club-activity">
          <p className="eyebrow">Try this together</p>
          <p>{pick.activity}</p>
        </div>
      </details>
      <p className="book-club-card__links">
        <Link href={entry.url}>Read the story</Link> · <Link href={activityPath(entry.slug)}>Printable activity pack</Link>
      </p>
    </article>
  );
}

export default function BookClubPage() {
  const entries = getKidsEntries();
  const picks = resolveBookClubPicks(entries);
  const today = buildTimeIso().slice(0, 10);
  const featured = bookClubPickForDate(picks, today);
  const rest = featured ? picks.filter((item) => item.entry.slug !== featured.entry.slug) : [];

  return (
    <div className="page">
      <JsonLd
        data={collectionJsonLd({
          name: "Family book club",
          description: "A story pick with family discussion questions and a simple activity.",
          path: "/book-club/",
          entries: picks.map((item) => item.entry),
        })}
      />
      <section className="section">
        <p className="eyebrow">Family book club</p>
        <h1 className="lede">One story, five questions, one small activity.</h1>
        <p className="lede__note">
          A new pick each week from the children&apos;s library, with questions to talk about at the
          table or at bedtime and one simple thing to make or do. No signup, no comments and no
          child accounts: everything is here to read together.
        </p>
      </section>

      {featured ? (
        <section className="section section--tight" aria-labelledby="featured-pick-heading">
          <article className="book-club-feature">
            <div className="book-club-feature__cover">
              <CoverImage entry={featured.entry} sizes="(min-width: 48rem) 12rem, 45vw" priority />
            </div>
            <div className="book-club-feature__copy">
              <p className="eyebrow">This week&apos;s pick</p>
              <h2 className="book-club-feature__title" id="featured-pick-heading">
                <Link href={featured.entry.url}>{featured.entry.title}</Link>
              </h2>
              <p className="book-club-feature__blurb">{featured.pick.blurb}</p>
              <h3 className="book-club-feature__subhead">Talk about it</h3>
              <ol className="book-club-questions">
                {featured.pick.questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ol>
              <div className="book-club-activity">
                <p className="eyebrow">Try this together</p>
                <p>{featured.pick.activity}</p>
              </div>
              <div className="actions">
                <Link className="btn btn--primary" href={featured.entry.url}>
                  Read “{featured.entry.title}”
                </Link>
                <Link className="btn btn--quiet" href={activityPath(featured.entry.slug)}>
                  Printable activity pack
                </Link>
              </div>
            </div>
          </article>
        </section>
      ) : (
        <section className="section section--tight">
          <p className="empty">Book club picks appear as stories are published.</p>
        </section>
      )}

      {rest.length > 0 ? (
        <section className="section section--tight" aria-labelledby="all-picks-heading">
          <h2 className="section__title" id="all-picks-heading">
            More book club picks
          </h2>
          <div className="book-club-grid">
            {rest.map((item) => (
              <PickCard key={item.entry.slug} item={item} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="section section--tight">
        <p className="lede__note">
          Want a whole sequence instead of one pick? Try <Link href="/paths/">reading paths</Link>,
          find a story on the <Link href="/browse/">story wall</Link>, or print a{" "}
          <Link href="/classroom/">classroom or homeschool pack</Link> for a group.
        </p>
      </section>
    </div>
  );
}

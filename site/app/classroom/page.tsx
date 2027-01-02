import type { Metadata } from "next";
import Link from "next/link";
import { ClassroomPack } from "@/components/ClassroomPack";
import { genreShelvesAt } from "@/lib/browse";
import { buildClassroomPack, type ClassroomPack as Pack } from "@/lib/classroom";
import { getEntriesAt, getKidsThemes } from "@/lib/content";
import { DEFAULT_TIER } from "@/lib/tiers";
import { genreSlug } from "@/lib/urls";

export const metadata: Metadata = {
  title: "Classroom and homeschool packs",
  description:
    "Pick a theme or genre shelf and print a classroom or homeschool pack: five stories, a word search, discussion questions, a group activity and a certificate. No student accounts.",
  alternates: { canonical: "/classroom/" },
};

export default function ClassroomPage() {
  const packs: Pack[] = [];
  for (const hub of getKidsThemes()) {
    const pack = buildClassroomPack({
      id: "theme-" + hub.slug,
      kind: "Theme",
      name: hub.title,
      intro: hub.summary,
      entries: hub.entries,
    });
    if (pack) packs.push(pack);
  }
  for (const shelf of genreShelvesAt(DEFAULT_TIER)) {
    const pack = buildClassroomPack({
      id: "genre-" + genreSlug(shelf.genre),
      kind: "Genre",
      name: shelf.label,
      intro: `Stories from the ${shelf.label} shelf: ${shelf.count} ${shelf.count === 1 ? "story" : "stories"} to read aloud or alone at home or in a group.`,
      entries: getEntriesAt(DEFAULT_TIER, shelf.genre),
    });
    if (pack) packs.push(pack);
  }

  return (
    <div className="page">
      <section className="section classroom__intro">
        <p className="eyebrow">Classroom and homeschool</p>
        <h1 className="lede">A lesson-sized pack from any shelf.</h1>
        <p className="lede__note">
          Pick a theme or genre and print a ready pack: up to five stories, a word search,
          discussion questions, a group activity and a certificate. There are no student accounts,
          no logins and nothing saved about your class. For a single story, each story page also has
          its own <Link href="/book-club/">book club pick</Link>.
        </p>
      </section>

      <section className="section section--tight" aria-label="Classroom packs">
        <ClassroomPack packs={packs} />
      </section>

      <section className="section section--tight">
        <p className="lede__note">
          Looking for a full story booklet? Every children&apos;s story page links to its printable
          activity pack and EPUB booklet.
        </p>
      </section>
    </div>
  );
}

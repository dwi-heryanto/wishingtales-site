"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PrintButton } from "@/components/PrintButton";
import { WordSearch } from "@/components/WordSearch";
import { readClassroomPackId, writeClassroomPackId, type ClassroomPack as Pack } from "@/lib/classroom";
import { genreLabel, readingLabel } from "@/lib/format";

export function ClassroomPack({ packs }: { packs: Pack[] }) {
  const [selectedId, setSelectedId] = useState(packs[0]?.id ?? "");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const fromUrl = readClassroomPackId(window.location.search);
    if (fromUrl && packs.some((pack) => pack.id === fromUrl)) setSelectedId(fromUrl);
    setMounted(true);
    const onPop = () => {
      const next = readClassroomPackId(window.location.search);
      if (next && packs.some((pack) => pack.id === next)) setSelectedId(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [packs]);

  useEffect(() => {
    if (!mounted || !selectedId) return;
    const qs = writeClassroomPackId(selectedId);
    const next = window.location.pathname + "?" + qs;
    if (window.location.pathname + window.location.search !== next) {
      window.history.replaceState(null, "", next + (window.location.hash || ""));
    }
  }, [selectedId, mounted]);

  const pack = useMemo(
    () => packs.find((candidate) => candidate.id === selectedId) ?? packs[0],
    [packs, selectedId],
  );

  if (!pack) {
    return <p className="empty">Classroom packs appear as stories are published.</p>;
  }

  return (
    <section className="classroom" aria-labelledby="classroom-pack-heading">
      {mounted ? (
        <div className="classroom__tools">
          <div className="classroom__select-wrap">
            <label htmlFor="classroom-pack-select">Choose a shelf</label>
            <select
              id="classroom-pack-select"
              className="explorer__select classroom__select"
              value={pack.id}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {packs.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.kind}: {option.name}
                </option>
              ))}
            </select>
          </div>
          <PrintButton label="Print classroom pack" />
          <Link className="btn btn--quiet" href="/book-club/">
            Family book club
          </Link>
        </div>
      ) : (
        <noscript>
          <p className="classroom__hint">
            Showing the {pack.name} pack. Use your browser’s Print command to print it.
          </p>
        </noscript>
      )}

      <article className="classroom-pack">
        <header className="classroom-pack__head">
          <p className="eyebrow">Classroom pack · {pack.kind}</p>
          <h2 className="classroom-pack__title" id="classroom-pack-heading">
            {pack.name}
          </h2>
          <p className="classroom-pack__intro">{pack.intro}</p>
          <p className="shelf-facts">
            {pack.stories.length} {pack.stories.length === 1 ? "story" : "stories"} · ages 8-12 ·
            read aloud or read alone · for classrooms, homeschools and reading groups
          </p>
        </header>

        <section className="print-section" aria-labelledby="classroom-stories-heading">
          <h3 id="classroom-stories-heading">Stories to read</h3>
          <ol className="classroom-stories">
            {pack.stories.map((story) => (
              <li key={story.slug}>
                <strong>
                  <Link href={story.url}>{story.title}</Link>
                </strong>
                <span className="classroom-story__meta">
                  {" "}
                  · {genreLabel(story.genre)} · {readingLabel(story.readingTime)}
                </span>
                <p>{story.summary}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="print-section" aria-labelledby="classroom-words-heading">
          <h3 id="classroom-words-heading">Word search and story words</h3>
          <p className="print-section__note">
            A word puzzle from the first story. Find the words, then talk about what they mean.
          </p>
          <WordSearch search={pack.search} />
        </section>

        <section className="print-section" aria-labelledby="classroom-questions-heading">
          <h3 id="classroom-questions-heading">Discussion questions</h3>
          <ol className="activity-prompts classroom-questions">
            {pack.questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
        </section>

        <section className="print-section" aria-labelledby="classroom-activity-heading">
          <h3 id="classroom-activity-heading">Group activity</h3>
          <p>{pack.groupActivity}</p>
        </section>

        <section className="print-section print-certificate" aria-labelledby="classroom-cert-heading">
          <h3 id="classroom-cert-heading">Group certificate</h3>
          <p>
            This group read together from the <strong>{pack.name}</strong> pack
            {pack.stories.length > 0 ? (
              <>
                , including <strong>“{pack.stories[0].title}”</strong>
              </>
            ) : null}
            .
          </p>
          <p className="print-sign">
            Group name: ____________________ · Date: ____________ · Signed: ____________________
          </p>
        </section>
      </article>

      {mounted ? (
        <p className="classroom__hint">
          No student accounts, no logins and nothing stored about your group. This page can be printed
          or saved as a PDF from your browser’s Print dialog.
        </p>
      ) : null}
    </section>
  );
}

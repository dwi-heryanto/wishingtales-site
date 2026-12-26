"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  EMPTY_PROVENANCE_FILTER,
  PROVENANCE_ERAS,
  authorFilterHref,
  eraLabel,
  matchesProvenance,
  provenanceHaystack,
  readProvenanceFilter,
  writeProvenanceFilter,
  yearLabel,
  type ProvenanceFilter,
  type ProvenanceItem,
} from "@/lib/provenance";

export function ProvenanceExplorer({ items }: { items: ProvenanceItem[] }) {
  const [filter, setFilter] = useState<ProvenanceFilter>({ ...EMPTY_PROVENANCE_FILTER });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const sync = () => setFilter(readProvenanceFilter(window.location.search));
    sync();
    setMounted(true);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const qs = writeProvenanceFilter(filter);
    const next = window.location.pathname + (qs ? "?" + qs : "") + (window.location.hash || "");
    if (window.location.pathname + window.location.search + window.location.hash !== next) {
      window.history.replaceState(null, "", next);
    }
  }, [filter, mounted]);

  const authors = useMemo(() => [...new Set(items.map((item) => item.author))].sort((a, b) => a.localeCompare(b)), [items]);
  const haystacks = useMemo(() => new Map(items.map((item) => [item.slug, provenanceHaystack(item)])), [items]);
  const visible = items.filter((item) => matchesProvenance(item, filter, haystacks.get(item.slug)));
  const active = Boolean(filter.q.trim() || filter.era || filter.author);

  const clear = () => setFilter({ ...EMPTY_PROVENANCE_FILTER });

  return (
    <section id="explorer" className="explorer" aria-labelledby="explorer-heading">
      <h2 id="explorer-heading" className="section__title">
        Provenance explorer
      </h2>
      <p className="explorer__intro">
        Search every retelling, or narrow the list by era or author. Each record names the
        source, the edition used and the day it was checked.
      </p>

      {mounted ? (
        <div className="explorer__tools">
          <div className="explorer__search" role="search">
            <label className="visually-hidden" htmlFor="provenance-search">
              Search sources, authors or editions
            </label>
            <input
              id="provenance-search"
              type="search"
              autoComplete="off"
              value={filter.q}
              onChange={(event) => setFilter({ ...filter, q: event.target.value })}
              placeholder="Try Grimm or 1889"
            />
          </div>
          <label className="explorer__select-wrap">
            <span className="visually-hidden">Era first published</span>
            <select
              className="explorer__select"
              aria-label="Filter by era first published"
              value={filter.era}
              onChange={(event) => setFilter({ ...filter, era: event.target.value as ProvenanceFilter["era"] })}
            >
              <option value="">All eras</option>
              {PROVENANCE_ERAS.map((era) => (
                <option key={era.id} value={era.id}>
                  {era.label}
                </option>
              ))}
            </select>
          </label>
          <label className="explorer__select-wrap">
            <span className="visually-hidden">Author</span>
            <select
              className="explorer__select"
              aria-label="Filter by author"
              value={filter.author}
              onChange={(event) => setFilter({ ...filter, author: event.target.value })}
            >
              <option value="">All authors</option>
              {authors.map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>
          </label>
          {active ? (
            <button type="button" className="btn btn--quiet" onClick={clear}>
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

      {mounted ? (
        <p className="explorer__status" role="status" aria-live="polite">
          {visible.length} {visible.length === 1 ? "classic matches" : "classics match"}
          {active ? " your filters" : ""}
        </p>
      ) : null}

      <div className="explorer__list">
        {items.map((item) => {
          const shown = !mounted || visible.includes(item);
          return (
            <article
              className="provenance-card"
              id={"classic-" + item.slug}
              key={item.slug}
              hidden={!shown}
            >
              <header className="provenance-card__head">
                <div>
                  <p className="eyebrow">
                    {eraLabel(item.era)} · first published {yearLabel(item.firstPublished)}
                  </p>
                  <h3 className="provenance-card__title">
                    <Link href={item.url}>{item.title}</Link>
                  </h3>
                  {item.sourceTale ? (
                    <p className="provenance-card__tale">Retelling of “{item.sourceTale}”</p>
                  ) : null}
                </div>
                <span className="provenance-card__ok">✓ Clears the 1930 / 1955 rule</span>
              </header>
              <dl className="provenance-card__facts">
                <dt>Author</dt>
                <dd>
                  {item.author} (d. {yearLabel(item.deathYear)})
                </dd>
                <dt>Source</dt>
                <dd>{item.source}</dd>
                <dt>Edition used</dt>
                <dd>{item.edition}</dd>
                <dt>Public domain because</dt>
                <dd>{item.pdBasis}</dd>
                <dt>Checked</dt>
                <dd>{item.verifiedOn}</dd>
                {item.notes ? (
                  <>
                    <dt>Notes</dt>
                    <dd>{item.notes}</dd>
                  </>
                ) : null}
              </dl>
              <p className="provenance-card__links">
                <Link href={item.url}>Read the retelling</Link> ·{" "}
                <a href={authorFilterHref(item.author)}>More by {item.author}</a>
              </p>
            </article>
          );
        })}
      </div>

      {mounted && visible.length === 0 ? (
        <div className="wall__empty">
          <h3 className="wall__empty-title">No classics match those filters</h3>
          <p>Try a broader search, or clear the filters to see all {items.length} classics.</p>
          <button type="button" className="btn btn--primary" onClick={clear}>
            Show all classics
          </button>
        </div>
      ) : null}
    </section>
  );
}

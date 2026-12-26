import type { Provenance } from "./schema.ts";

/**
 * The retold-classics provenance explorer (task 37). The data already lives in classic
 * frontmatter; these helpers classify eras, check the sourcing rule and filter the
 * static list without reading files.
 */
export const PROVENANCE_RULE = { firstPublishedMax: 1930, deathYearMax: 1955 } as const;

export type ProvenanceEra = "pre-1800" | "1800s" | "1900s";

export const PROVENANCE_ERAS: readonly { id: ProvenanceEra; label: string }[] = [
  { id: "pre-1800", label: "Before 1800" },
  { id: "1800s", label: "1800–1899" },
  { id: "1900s", label: "1900–1930" },
];

export type ProvenanceItem = {
  slug: string;
  title: string;
  url: string;
  sourceTale?: string;
  source: string;
  author: string;
  deathYear: number;
  firstPublished: number;
  edition: string;
  pdBasis: string;
  verifiedOn: string;
  notes?: string;
  era: ProvenanceEra;
};

export function yearLabel(year: number | undefined): string {
  if (year === undefined) return "unknown";
  return year < 0 ? `${-year} BCE` : String(year);
}

export function eraOf(firstPublished: number): ProvenanceEra {
  if (firstPublished < 1800) return "pre-1800";
  if (firstPublished < 1900) return "1800s";
  return "1900s";
}

export function eraLabel(era: ProvenanceEra): string {
  return PROVENANCE_ERAS.find((item) => item.id === era)?.label ?? era;
}

export function provenanceRuleCheck(provenance: Pick<Provenance, "firstPublished" | "deathYear">): {
  firstPublishedOk: boolean;
  authorDeathOk: boolean;
  passes: boolean;
} {
  const firstPublishedOk = provenance.firstPublished <= PROVENANCE_RULE.firstPublishedMax;
  const authorDeathOk = provenance.deathYear <= PROVENANCE_RULE.deathYearMax;
  return { firstPublishedOk, authorDeathOk, passes: firstPublishedOk && authorDeathOk };
}

export function authorFilterHref(author: string): string {
  return "/sources/?author=" + encodeURIComponent(author) + "#explorer";
}

export function provenanceItem(entry: {
  slug: string;
  title: string;
  url: string;
  sourceTale?: string;
  provenance?: Provenance;
}): ProvenanceItem | null {
  const p = entry.provenance;
  if (!p) return null;
  return {
    slug: entry.slug,
    title: entry.title,
    url: entry.url,
    ...(entry.sourceTale ? { sourceTale: entry.sourceTale } : {}),
    source: p.source,
    author: p.author,
    deathYear: p.deathYear,
    firstPublished: p.firstPublished,
    edition: p.edition,
    pdBasis: p.pdBasis,
    verifiedOn: p.verifiedOn,
    ...(p.notes ? { notes: p.notes } : {}),
    era: eraOf(p.firstPublished),
  };
}

export function provenanceStats(items: ProvenanceItem[]): {
  total: number;
  authors: number;
  earliest: number | null;
  latest: number | null;
  byEra: Record<ProvenanceEra, number>;
} {
  const byEra: Record<ProvenanceEra, number> = { "pre-1800": 0, "1800s": 0, "1900s": 0 };
  for (const item of items) byEra[item.era] += 1;
  const years = items.map((item) => item.firstPublished);
  return {
    total: items.length,
    authors: new Set(items.map((item) => item.author)).size,
    earliest: years.length > 0 ? Math.min(...years) : null,
    latest: years.length > 0 ? Math.max(...years) : null,
    byEra,
  };
}

export type ProvenanceFilter = { q: string; era: "" | ProvenanceEra; author: string };

export const EMPTY_PROVENANCE_FILTER: ProvenanceFilter = { q: "", era: "", author: "" };

export function normalise(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function provenanceHaystack(item: ProvenanceItem): string {
  return normalise(
    [
      item.title,
      item.sourceTale ?? "",
      item.source,
      item.author,
      String(item.firstPublished),
      String(item.deathYear),
      item.edition,
      item.pdBasis,
      item.notes ?? "",
    ].join(" "),
  );
}

export function matchesProvenance(item: ProvenanceItem, filter: ProvenanceFilter, haystack = provenanceHaystack(item)): boolean {
  if (filter.era && item.era !== filter.era) return false;
  if (filter.author && item.author !== filter.author) return false;
  const q = normalise(filter.q);
  if (q && !haystack.includes(q)) return false;
  return true;
}

export function readProvenanceFilter(search: string): ProvenanceFilter {
  const params = new URLSearchParams(search);
  const eraParam = params.get("era") ?? "";
  const era = PROVENANCE_ERAS.some((item) => item.id === eraParam) ? (eraParam as ProvenanceEra) : "";
  return {
    q: (params.get("q") ?? "").slice(0, 120),
    era,
    author: params.get("author") ?? "",
  };
}

export function writeProvenanceFilter(filter: ProvenanceFilter): string {
  const params = new URLSearchParams();
  if (filter.q.trim()) params.set("q", filter.q.trim());
  if (filter.era) params.set("era", filter.era);
  if (filter.author) params.set("author", filter.author);
  return params.toString();
}

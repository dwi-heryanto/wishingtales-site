/**
 * Full-text prose search (task 34): a build-time JSON index fetched lazily by the
 * browse wall. Pure matching and snippet helpers are shared with the build script and
 * tested directly.
 */
export type SearchStory = {
  slug: string;
  title: string;
  url: string;
  summary: string;
  text: string;
};

export type SearchIndex = {
  version: 1;
  stories: SearchStory[];
};

export type SearchHit = {
  slug: string;
  title: string;
  url: string;
  snippet: string;
  score: number;
};

export function plainProse(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|\*|_|`|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normaliseSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function searchTokens(query: string): string[] {
  return normaliseSearch(query)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

function countOccurrences(haystack: string, needle: string, max = 10): number {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while (count < max) {
    const found = haystack.indexOf(needle, index);
    if (found === -1) break;
    count += 1;
    index = found + needle.length;
  }
  return count;
}

export function makeSnippet(text: string, tokens: string[], maxLength = 170): string {
  const lower = text.toLowerCase();
  let found = -1;
  for (const token of tokens) {
    found = lower.indexOf(token);
    if (found !== -1) break;
  }
  if (found === -1) {
    return text.length <= maxLength ? text : text.slice(0, maxLength - 1).trimEnd() + "…";
  }
  const start = Math.max(0, found - 55);
  let slice = text.slice(start, start + maxLength);
  if (start > 0) slice = slice.replace(/^\S*\s/, "… ");
  else slice = slice.trimStart();
  if (start + maxLength < text.length) {
    const cut = slice.replace(/\s+\S*$/, "");
    slice = (cut || slice).trimEnd() + "…";
  }
  return slice.replace(/\s+/g, " ").trim();
}

export function searchProseIndex(index: SearchIndex, query: string, limit = 5): SearchHit[] {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [];
  const phrase = normaliseSearch(query.trim());
  const hits: SearchHit[] = [];

  for (const story of index.stories) {
    const title = normaliseSearch(story.title);
    const summary = normaliseSearch(story.summary);
    const text = normaliseSearch(story.text);
    const haystack = title + " " + summary + " " + text;
    if (!tokens.every((token) => haystack.includes(token))) continue;

    let score = 0;
    if (title.includes(phrase)) score += 100;
    if (summary.includes(phrase)) score += 20;
    if (text.includes(phrase)) score += 12;
    for (const token of tokens) {
      if (title.includes(token)) score += 14;
      if (summary.includes(token)) score += 5;
      score += countOccurrences(text, token) * 2;
    }
    hits.push({
      slug: story.slug,
      title: story.title,
      url: story.url,
      snippet: makeSnippet(story.text, tokens),
      score,
    });
  }

  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}

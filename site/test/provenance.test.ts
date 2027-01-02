import assert from "node:assert/strict";
import test from "node:test";
import { getKidsClassics } from "../lib/content.ts";
import {
  EMPTY_PROVENANCE_FILTER,
  PROVENANCE_RULE,
  eraOf,
  matchesProvenance,
  provenanceItem,
  provenanceRuleCheck,
  provenanceStats,
  readProvenanceFilter,
  writeProvenanceFilter,
  yearLabel,
  type ProvenanceItem,
} from "../lib/provenance.ts";

test("eras split first publication at 1800 and 1900", () => {
  assert.equal(eraOf(534), "pre-1800");
  assert.equal(eraOf(1799), "pre-1800");
  assert.equal(eraOf(1800), "1800s");
  assert.equal(eraOf(1899), "1800s");
  assert.equal(eraOf(1900), "1900s");
  assert.equal(eraOf(1921), "1900s");
});

test("the sourcing rule requires both publication and author-death thresholds", () => {
  assert.equal(PROVENANCE_RULE.firstPublishedMax, 1930);
  assert.equal(PROVENANCE_RULE.deathYearMax, 1955);
  assert.deepEqual(provenanceRuleCheck({ firstPublished: 1930, deathYear: 1955 }), {
    firstPublishedOk: true,
    authorDeathOk: true,
    passes: true,
  });
  assert.equal(provenanceRuleCheck({ firstPublished: 1931, deathYear: 1900 }).passes, false);
  assert.equal(provenanceRuleCheck({ firstPublished: 1900, deathYear: 1956 }).passes, false);
  assert.equal(yearLabel(-600), "600 BCE");
  assert.equal(yearLabel(1812), "1812");
  assert.equal(yearLabel(undefined), "unknown");
});

test("filter parsing, writing and matching follow era, author and text", () => {
  const filter = readProvenanceFilter("?q=grimm&era=1800s&author=Jacob+and+Wilhelm+Grimm");
  assert.deepEqual(filter, { q: "grimm", era: "1800s", author: "Jacob and Wilhelm Grimm" });
  assert.equal(writeProvenanceFilter(filter), "q=grimm&era=1800s&author=Jacob+and+Wilhelm+Grimm");
  assert.equal(writeProvenanceFilter(EMPTY_PROVENANCE_FILTER), "");
  assert.deepEqual(readProvenanceFilter("?era=bogus"), { ...EMPTY_PROVENANCE_FILTER, era: "" });

  const item: ProvenanceItem = {
    slug: "a",
    title: "The Promise at the Well",
    url: "/8-12/folk-tale/a/",
    sourceTale: "The Frog Prince",
    source: "Jacob and Wilhelm Grimm, \"The Frog Prince\"",
    author: "Jacob and Wilhelm Grimm",
    deathYear: 1863,
    firstPublished: 1812,
    edition: "Project Gutenberg ebook 19068",
    pdBasis: "authors died 1863 and 1859",
    verifiedOn: "2026-10-14",
    era: "1800s",
  };
  assert.equal(matchesProvenance(item, EMPTY_PROVENANCE_FILTER), true);
  assert.equal(matchesProvenance(item, { q: "frog", era: "", author: "" }), true);
  assert.equal(matchesProvenance(item, { q: "gutenberg", era: "", author: "" }), true);
  assert.equal(matchesProvenance(item, { q: "frog", era: "1900s", author: "" }), false);
  assert.equal(matchesProvenance(item, { q: "", era: "", author: "Another Author" }), false);
});

test("every published children's classic has a complete passing provenance record", () => {
  const classics = getKidsClassics();
  const items = classics.map((entry) => provenanceItem(entry)).filter((item): item is ProvenanceItem => item !== null);
  assert.equal(items.length, classics.length);
  for (const entry of classics) {
    assert.ok(entry.provenance, entry.slug + " has no provenance");
    assert.equal(provenanceRuleCheck(entry.provenance!).passes, true, entry.slug + " breaks the sourcing rule");
    assert.ok(entry.provenance!.source.length > 0);
    assert.ok(entry.provenance!.edition.length > 0);
    assert.ok(entry.provenance!.verifiedOn.length > 0);
  }
  const stats = provenanceStats(items);
  assert.equal(stats.total, items.length);
  assert.equal(stats.byEra["pre-1800"] + stats.byEra["1800s"] + stats.byEra["1900s"], items.length);
  assert.ok((stats.earliest ?? 0) <= (stats.latest ?? 0));
  assert.ok(stats.authors >= 1);
});

#!/usr/bin/env node
/**
 * Generates the static full-text search index after the site export. Only children's
 * stories are indexed: /browse/ is a children's page, so gated story prose must not
 * travel in a public JSON file.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { getKidsEntries } from "../lib/content.ts";
import { plainProse } from "../lib/search.ts";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SITE_OUT = path.join(ROOT, "site", "out");

if (!fs.existsSync(SITE_OUT)) {
  console.error("site/out is missing — run the site build first.");
  process.exit(1);
}

const stories = getKidsEntries().map((entry) => ({
  slug: entry.slug,
  title: entry.title,
  url: entry.url,
  summary: entry.summary,
  text: plainProse(entry.body),
}));
const payload = JSON.stringify({ version: 1, stories });
fs.writeFileSync(path.join(SITE_OUT, "search-index.json"), payload);
console.log(`wrote search-index.json — ${stories.length} stories, ${Math.round(payload.length / 1024)} KB`);

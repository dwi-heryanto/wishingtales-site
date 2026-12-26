#!/usr/bin/env node
/**
 * Generates downloadable EPUB booklets for every children's story after the static
 * export. Adult stories are skipped: public /books/*.epub files must not bypass the
 * 13+ gate. Writes into site/out/books (deployed, not committed).
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { getKidsEntries } from "../lib/content.ts";
import { buildEpub } from "../lib/epub.ts";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SITE_OUT = path.join(ROOT, "site", "out");
const BOOKS = path.join(SITE_OUT, "books");

if (!fs.existsSync(SITE_OUT)) {
  console.error("site/out is missing — run the site build first.");
  process.exit(1);
}

fs.rmSync(BOOKS, { recursive: true, force: true });
fs.mkdirSync(BOOKS, { recursive: true });

let bytes = 0;
let written = 0;
for (const entry of getKidsEntries()) {
  const coverRel = entry.cover.replace(/^\/+/, "");
  const coverPath = path.join(ROOT, "site", "public", coverRel);
  const cover = fs.existsSync(coverPath)
    ? { bytes: fs.readFileSync(coverPath), ext: path.extname(coverRel).slice(1).toLowerCase() }
    : undefined;
  const epub = buildEpub(entry, cover);
  fs.writeFileSync(path.join(BOOKS, entry.slug + ".epub"), epub);
  bytes += epub.length;
  written += 1;
}

console.log(`wrote ${written} EPUB booklet(s) to site/out/books — ${Math.round(bytes / 1024)} KB`);

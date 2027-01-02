import assert from "node:assert/strict";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { escapeXhtml, markdownToXhtml } from "../lib/booklet.ts";
import { buildEpub, buildZip } from "../lib/epub.ts";

type ZipEntry = { name: string; data: Buffer; method: number };

function readZip(buffer: Buffer): ZipEntry[] {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, "end of central directory");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = method === 0 ? compressed : inflateRawSync(compressed);
    entries.push({ name, data, method });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test("XHTML conversion escapes text and supports the story markdown subset", () => {
  assert.equal(escapeXhtml(`A & B < C "quote"`), "A &amp; B &lt; C &quot;quote&quot;");
  const html = markdownToXhtml(
    `## A heading\n\nHe said **hello** to *her* & ran.\n\n***\n\n> A quote\n\n- one\n- two\n\n[site](/browse/) [bad](javascript:alert(1))`,
  );
  assert.ok(html.includes("<h2>A heading</h2>"));
  assert.ok(html.includes("<strong>hello</strong>"));
  assert.ok(html.includes("<em>her</em>"));
  assert.ok(html.includes("&amp; ran"));
  assert.ok(html.includes('class="scene-break"'));
  assert.ok(html.includes("<blockquote><p>A quote</p></blockquote>"));
  assert.ok(html.includes("<ul><li>one</li><li>two</li></ul>"));
  assert.ok(html.includes('href="https://wishingtales.tech/browse/"'));
  assert.ok(!html.includes("javascript:"));
});

test("ZIP writer stores the mimetype first with a valid central directory", () => {
  const zip = buildZip([
    { name: "mimetype", data: Buffer.from("application/epub+zip"), store: true },
    { name: "OEBPS/test.txt", data: Buffer.from("hello ".repeat(200)) },
  ]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt16LE(8), 0);
  const entries = readZip(zip);
  assert.deepEqual(entries.map((entry) => entry.name), ["mimetype", "OEBPS/test.txt"]);
  assert.equal(entries[0].method, 0);
  assert.equal(entries[0].data.toString("utf8"), "application/epub+zip");
  assert.equal(entries[1].method, 8);
  assert.equal(entries[1].data.toString("utf8"), "hello ".repeat(200));
});

test("EPUB booklets contain the package, nav, story and cover", () => {
  const entry = {
    slug: "the-first-lantern",
    title: "The First Lantern",
    summary: "A lamp goes out.",
    byline: "WishingTales",
    publishedAt: "2026-10-12",
    body: "The lamp went out.\n\nNell climbed the **tower**.",
    coverAlt: "A lantern on a harbour wall.",
    provenance: undefined,
  };
  const cover = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const epub = buildEpub(entry, { bytes: cover, ext: "jpg" });
  assert.equal(epub.subarray(0, 4).toString("hex"), "504b0304");
  const entries = Object.fromEntries(readZip(epub).map((item) => [item.name, item]));
  assert.equal(entries["mimetype"].method, 0);
  assert.equal(entries["mimetype"].data.toString("utf8"), "application/epub+zip");
  assert.ok(entries["META-INF/container.xml"].data.toString("utf8").includes("OEBPS/content.opf"));
  const opf = entries["OEBPS/content.opf"].data.toString("utf8");
  assert.ok(opf.includes("<dc:title>The First Lantern</dc:title>"));
  assert.ok(opf.includes('properties="cover-image"'));
  assert.ok(opf.includes('properties="nav"'));
  const story = entries["OEBPS/story.xhtml"].data.toString("utf8");
  assert.ok(story.includes("<strong>tower</strong>"));
  assert.ok(story.includes("<h1>The First Lantern</h1>"));
  assert.ok(entries["OEBPS/cover.jpg"].data.equals(Buffer.from(cover)));
  assert.ok(entries["OEBPS/nav.xhtml"].data.toString("utf8").includes("story.xhtml"));
});

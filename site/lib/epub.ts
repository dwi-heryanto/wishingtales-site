import { deflateRawSync } from "node:zlib";
import type { Entry } from "./content.ts";
import { escapeXhtml, markdownToXhtml } from "./booklet.ts";

/**
 * A small, dependency-free EPUB 3 writer for story booklets (task 27). Build-time
 * only: it creates the ZIP container with a fixed timestamp so the same content
 * produces the same file, and writes EPUB files into site/out/books after the
 * static export finishes.
 */

type ZipFile = { name: string; data: Buffer; store?: boolean };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZip(files: ZipFile[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = file.data;
    const method = file.store ? 0 : 8;
    const compressed = file.store ? data : deflateRawSync(data, { level: 9 });
    const checksum = crc32(data);

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const central = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, central, eocd]);
}

export type EpubCover = { bytes: Uint8Array; ext: string };

export type EpubEntry = Pick<
  Entry,
  "slug" | "title" | "summary" | "byline" | "publishedAt" | "body" | "coverAlt" | "provenance"
>;

const EPUB_STYLE = `body { margin: 5%; font-family: Georgia, "Times New Roman", serif; line-height: 1.65; color: #1c1917; }
h1 { font-size: 1.8em; line-height: 1.2; margin: 0 0 0.25em; }
h2 { font-size: 1.3em; line-height: 1.3; margin: 1.4em 0 0.4em; }
h3 { font-size: 1.1em; margin: 1.2em 0 0.3em; }
p { margin: 0 0 0.85em; }
.byline, .summary, .colophon, .provenance { color: #555; }
.summary { font-style: italic; margin-bottom: 1.6em; }
.scene-break { text-align: center; letter-spacing: 0.3em; margin: 1.2em 0; }
blockquote { margin: 1em 1.5em; font-style: italic; }
.cover { text-align: center; }
.cover img { max-width: 100%; max-height: 100vh; }
.colophon { margin-top: 2em; font-size: 0.85em; }
.provenance { margin-top: 2em; font-size: 0.9em; }
`;

function year(value: number | undefined): string {
  if (value === undefined) return "unknown";
  return value < 0 ? `${-value} BCE` : String(value);
}

function provenanceXhtml(entry: EpubEntry): string {
  const source = entry.provenance;
  if (!source) return "";
  return (
    '<section class="provenance"><h2>Where this story comes from</h2>' +
    "<p>Retold from " +
    escapeXhtml(source.source) +
    " by " +
    escapeXhtml(source.author) +
    " (d. " +
    escapeXhtml(year(source.deathYear)) +
    "), first published " +
    escapeXhtml(year(source.firstPublished)) +
    ".</p><p>Edition used: " +
    escapeXhtml(source.edition) +
    ".</p><p>Public domain because " +
    escapeXhtml(source.pdBasis) +
    ".</p><p>This is a retelling in new words, not a copy of the original text.</p></section>"
  );
}

export function epubDocuments(entry: EpubEntry, cover?: EpubCover): { files: ZipFile[] } {
  if (!/^[a-z0-9-]+$/.test(entry.slug)) throw new Error("Invalid slug for EPUB: " + entry.slug);
  const cleanExt = cover?.ext.toLowerCase() === "png" ? "png" : "jpg";
  const mediaType = cleanExt === "png" ? "image/png" : "image/jpeg";
  const identifier = "urn:wishingtales:" + entry.slug;
  const modified = /^\d{4}-\d{2}-\d{2}$/.test(entry.publishedAt)
    ? entry.publishedAt + "T00:00:00Z"
    : "2000-01-01T00:00:00Z";

  const title = escapeXhtml(entry.title);
  const summary = escapeXhtml(entry.summary);
  const byline = escapeXhtml(entry.byline);

  const coverManifest = cover
    ? `<item id="cover-image" href="cover.${cleanExt}" media-type="${mediaType}" properties="cover-image"/><item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>`
    : "";
  const coverMeta = cover ? '<meta name="cover" content="cover-image"/>' : "";
  const coverSpine = cover ? '<itemref idref="cover-page"/>' : "";
  const coverNav = cover ? '<li><a href="cover.xhtml">Cover</a></li>' : "";
  const coverNcx = cover
    ? `<navPoint id="nav-cover" playOrder="1"><navLabel><text>Cover</text></navLabel><content src="cover.xhtml"/></navPoint>`
    : "";
  const storyOrder = cover ? 2 : 1;

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${identifier}</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>${byline}</dc:creator>
    <dc:language>en</dc:language>
    <dc:date>${escapeXhtml(entry.publishedAt)}</dc:date>
    <dc:description>${summary}</dc:description>
    <dc:publisher>WishingTales</dc:publisher>
    ${entry.provenance ? `<dc:source>${escapeXhtml(entry.provenance.source)}</dc:source>` : ""}
    ${coverMeta}
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
    <item id="story" href="story.xhtml" media-type="application/xhtml+xml"/>
    ${coverManifest}
  </manifest>
  <spine toc="ncx">
    ${coverSpine}
    <itemref idref="story"/>
  </spine>
</package>
`;

  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
  <head><title>Contents</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>Contents</h1>
      <ol>${coverNav}<li><a href="story.xhtml">${title}</a></li></ol>
    </nav>
  </body>
</html>
`;

  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${identifier}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${title}</text></docTitle>
  <navMap>
    ${coverNcx}
    <navPoint id="nav-story" playOrder="${storyOrder}"><navLabel><text>${title}</text></navLabel><content src="story.xhtml"/></navPoint>
  </navMap>
</ncx>
`;

  const story = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
  <head><title>${title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
  <body>
    <h1>${title}</h1>
    <p class="byline">${byline}</p>
    <p class="summary">${summary}</p>
    <div class="story">
${markdownToXhtml(entry.body)}
    </div>
    ${provenanceXhtml(entry)}
    <p class="colophon">From WishingTales · https://wishingtales.tech/ · Written with an AI writing tool and checked automatically before publishing.</p>
  </body>
</html>
`;

  const coverPage = cover
    ? `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
  <head><title>Cover</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
  <body><div class="cover"><img src="cover.${cleanExt}" alt="${escapeXhtml(entry.coverAlt)}"/></div></body>
</html>
`
    : null;

  const files: ZipFile[] = [
    { name: "mimetype", data: Buffer.from("application/epub+zip", "utf8"), store: true },
    {
      name: "META-INF/container.xml",
      data: Buffer.from(
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
          '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>' +
          "</container>",
        "utf8",
      ),
    },
    { name: "OEBPS/content.opf", data: Buffer.from(opf, "utf8") },
    { name: "OEBPS/nav.xhtml", data: Buffer.from(nav, "utf8") },
    { name: "OEBPS/toc.ncx", data: Buffer.from(ncx, "utf8") },
    { name: "OEBPS/style.css", data: Buffer.from(EPUB_STYLE, "utf8") },
    { name: "OEBPS/story.xhtml", data: Buffer.from(story, "utf8") },
  ];
  if (cover && coverPage) {
    files.push({ name: "OEBPS/cover.xhtml", data: Buffer.from(coverPage, "utf8") });
    files.push({ name: "OEBPS/cover." + cleanExt, data: Buffer.from(cover.bytes) });
  }
  return { files };
}

export function buildEpub(entry: EpubEntry, cover?: EpubCover): Buffer {
  return buildZip(epubDocuments(entry, cover).files);
}

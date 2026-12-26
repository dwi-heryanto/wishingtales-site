import { audioUrl } from "@/lib/audio";
import { getNarratedEntries } from "@/lib/content";
import { SITE, absUrl } from "@/lib/site";

export const dynamic = "force-static";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function durationLabel(seconds: number): string {
  const total = Math.max(1, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return [hours, minutes, rest].map((value) => String(value).padStart(2, "0")).join(":");
}

function episodeDate(generatedAt: string | undefined, publishedAt: string): string {
  const raw = generatedAt ?? publishedAt + "T06:00:00Z";
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date.toUTCString() : new Date(publishedAt + "T06:00:00Z").toUTCString();
}

/**
 * The narrated children's stories as a podcast feed: channel art, episode art,
 * durations and MP3 enclosures served by the R2 audio route. Gated tiers never
 * enter it; the static export builds this once per publish.
 */
export function GET() {
  const episodes = getNarratedEntries();
  const artwork = absUrl("/podcast-cover.jpg");
  const channelTitle = SITE.name + " Bedtime Stories";
  const channelDescription =
    "Short narrated stories to read aloud, or listen to alone: bedtime tales for ages 8 to 12.";

  const items = episodes.map(({ entry, seconds, bytes, generatedAt }) => {
    const audio = audioUrl(entry.slug);
    const enclosureLength = bytes && bytes > 0 ? bytes : Math.round(seconds * 8000);
    return [
      "    <item>",
      "      <title>" + escapeXml(entry.title) + "</title>",
      "      <link>" + escapeXml(absUrl(entry.url)) + "</link>",
      '      <guid isPermaLink="true">' + escapeXml(absUrl(entry.url)) + "</guid>",
      "      <pubDate>" + escapeXml(episodeDate(generatedAt, entry.publishedAt)) + "</pubDate>",
      "      <description>" + escapeXml(entry.summary) + "</description>",
      '      <enclosure url="' + escapeXml(audio) + '" length="' + enclosureLength + '" type="audio/mpeg" />',
      "      <itunes:duration>" + durationLabel(seconds) + "</itunes:duration>",
      "      <itunes:explicit>false</itunes:explicit>",
      "    </item>",
    ].join("\n");
  });

  const owner = [
    "    <itunes:owner>",
    "      <itunes:name>" + escapeXml(SITE.name) + "</itunes:name>",
    ...(SITE.contactEmail ? ["      <itunes:email>" + escapeXml(SITE.contactEmail) + "</itunes:email>"] : []),
    "    </itunes:owner>",
  ].join("\n");

  const xml =
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">',
      "  <channel>",
      "    <title>" + escapeXml(channelTitle) + "</title>",
      "    <link>" + escapeXml(absUrl("/")) + "</link>",
      '    <atom:link href="' + escapeXml(absUrl("/podcast.xml")) + '" rel="self" type="application/rss+xml" />',
      "    <description>" + escapeXml(channelDescription) + "</description>",
      "    <language>en</language>",
      "    <itunes:author>" + escapeXml(SITE.name) + "</itunes:author>",
      "    <itunes:summary>" + escapeXml(channelDescription) + "</itunes:summary>",
      "    <itunes:explicit>false</itunes:explicit>",
      "    <itunes:type>episodic</itunes:type>",
      '    <itunes:category text="Kids &amp; Family"><itunes:category text="Stories for Kids" /></itunes:category>',
      owner,
      "    <image>",
      "      <url>" + escapeXml(artwork) + "</url>",
      "      <title>" + escapeXml(channelTitle) + "</title>",
      "      <link>" + escapeXml(absUrl("/")) + "</link>",
      "    </image>",
      '    <itunes:image href="' + escapeXml(artwork) + '" />',
      ...items,
      "  </channel>",
      "</rss>",
      "",
    ].join("\n");

  return new Response(xml, {
    headers: { "content-type": "application/rss+xml; charset=utf-8" },
  });
}

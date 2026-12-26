import type { Metadata } from "next";
import Link from "next/link";
import { ReadingStatsPanel } from "@/components/ReadingStatsPanel";

export const metadata: Metadata = {
  title: "Reading stats",
  description:
    "Your local reading log: minutes read, stories finished, a gentle streak, weekly chart and badges. Kept in this browser, never uploaded.",
  alternates: { canonical: "/stats/" },
  robots: { index: false, follow: true },
};

export default function StatsPage() {
  return (
    <div className="page stats">
      <section className="section stats__intro">
        <p className="eyebrow">Your reading</p>
        <h1 className="lede">Reading stats</h1>
        <p className="lede__note">
          A quiet record of the time you have spent in stories: minutes read, stories finished, a
          gentle streak and a few badges. Everything is counted in this browser and nothing is sent
          anywhere. <Link href="/favorites/">Favorites</Link> and reading paths live here too.
        </p>
      </section>
      <noscript>
        <p className="empty">
          Reading stats need JavaScript — they are kept in your browser, not on the site.
        </p>
      </noscript>
      <ReadingStatsPanel />
    </div>
  );
}

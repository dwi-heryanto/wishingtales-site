import type { Metadata } from "next";
import Link from "next/link";
import { TonightPanel } from "@/components/StoryOfNight";
import { buildTimeIso, getKidsEntries } from "@/lib/content";
import { storyOfTheNight, toNightStory } from "@/lib/night";

export const metadata: Metadata = {
  title: "Tonight’s bedtime story",
  description:
    "One story picked for tonight, with a small wind-down checklist, a lights-out countdown and a calendar reminder.",
  alternates: { canonical: "/tonight/" },
};

export default function TonightPage() {
  const dateKey = buildTimeIso().slice(0, 10);
  const pick = storyOfTheNight(getKidsEntries(), dateKey);

  return (
    <div className="page">
      {pick ? (
        <TonightPanel initialPick={toNightStory(pick)} initialDate={dateKey} />
      ) : (
        <section className="section section--tight">
          <p className="eyebrow">Story of the night</p>
          <h1 className="lede">Tonight’s story</h1>
          <p className="empty">Stories appear as they are published.</p>
        </section>
      )}
      <nav className="night-links" aria-label="More nights">
        <Link className="btn btn--quiet" href="/tonight/archive/">
          Story of the Night archive
        </Link>
        <Link className="btn btn--quiet" href="/tonight/calendar/">
          Seasonal calendars
        </Link>
      </nav>
    </div>
  );
}

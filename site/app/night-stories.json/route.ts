import { getKidsEntries } from "@/lib/content";
import { toNightStory } from "@/lib/night";

export const dynamic = "force-static";

/** The children's library in the compact shape the client night-pick island reads. */
export function GET() {
  return Response.json(getKidsEntries().map(toNightStory));
}

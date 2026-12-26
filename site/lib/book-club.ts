import type { Entry } from "./content.ts";

/**
 * The family book club (task 32): one curated pick per week, five discussion questions
 * and one small activity. Editorial content lives here so the page and the weekly
 * digest read the same list; no user-generated content and no moderation.
 */
export type BookClubPick = {
  slug: string;
  blurb: string;
  questions: readonly string[];
  activity: string;
};

export const BOOK_CLUB_PICKS: readonly BookClubPick[] = [
  {
    slug: "the-cartographers-compass-points-home",
    blurb:
      "A compass that stops pointing north sends Juniper over the hills and straight into someone else's problem.",
    questions: [
      "Juniper's grandfather says a wrong coastline is “wrong in a different way”. Why might a mistake be progress?",
      "The compass stops pointing north. What does the story suggest it is pointing at instead, and how do you know?",
      "Tam decides to walk with Juniper even though he does not know her. What makes a stranger feel like a friend?",
      "When Juniper finds the lamb, the compass turns back the way she came. Why is “home” the right way to end the journey?",
      "Juniper's grandfather once followed the same compass and found a goat in a ditch. Why does he say he gave it to her “when you were ready”?",
    ],
    activity:
      "Make a compass map: draw your neighbourhood from memory, mark one place you love and one you have never visited, then take a walk to the unknown place with a grown-up.",
  },
  {
    slug: "the-whispering-coat",
    blurb:
      "A coat from the lost-and-found whispers in the night and leads Nell towards a boy who has waited a long time to be heard.",
    questions: [
      "Nell's mother says coats do not make noises. Why does the story begin with a grown-up not believing her?",
      "The coat's whispers become words only after Nell listens carefully. What changes when she stops pulling away?",
      "Nell sings her grandmother's lullaby to calm the coat. What songs, stories or sayings does your family use when things feel frightening?",
      "The boy says “That's the one.” Why do you think the lullaby reaches him when the coat's pulling cannot?",
      "Nell lets the coat go into the sea. Was that the ending you expected? What would you have done with the coat?",
    ],
    activity:
      "Make a family lullaby list: ask a grown-up for a song or rhyme they remember from childhood, write the first line on a card and teach it to someone at home.",
  },
  {
    slug: "the-apricot-jam-under-the-stairs",
    blurb:
      "An old jar of jam gives Maya a way to bring the whole family to the table and to remember her grandmother.",
    questions: [
      "Maya finds the jam behind the birthday candles. Why does the story make the jar hard to find?",
      "Why does Sam worry the jam is mouldy, and what helps him try it?",
      "The mother says the jam tastes like “the summer before she left”. How can a taste bring back a memory?",
      "Maya writes to her grandmother for the recipe. Why does she want to make the jam again rather than save the jar?",
      "The family calls it “the best jam in the world” because they say so. What makes a thing in your home special even if it is ordinary?",
    ],
    activity:
      "Make toast for someone: choose a topping, make a snack for a family member or neighbour and ask them what food reminds them of a happy day.",
  },
  {
    slug: "the-window-box-that-bloomed-at-midnight",
    blurb:
      "Caring for Mrs. Alvarez's window box teaches Ana that a street is full of neighbours she has not met yet.",
    questions: [
      "Mrs. Alvarez leaves the window box “in Ana's care”. What is the difference between lending something and looking after it?",
      "Why does Mr. Okafor know when the moonflowers will bloom? What does he share besides advice?",
      "Ana meets more neighbours while the box is in her care. How can one small job make a place feel bigger?",
      "Mrs. Alvarez says she called the flowers “a surprise” on purpose. Why did she want Ana to discover them at night?",
      "At the end Ana “didn't need to prove anything to anyone”. When have you done something just because you wanted to?",
    ],
    activity:
      "Look out of one window after dark for five minutes and list every light, plant or sound you notice that you usually miss during the day.",
  },
  {
    slug: "the-ballad-of-mulan",
    blurb:
      "Mulan takes her father's place in the army and comes home twelve years later to a family, a loom and friends who never guessed.",
    questions: [
      "Why does Mulan ride in her father's place, and what does her family risk by letting her go?",
      "Tien never once looked at Mulan's boots. Why is that detail funny, and what does it say about how people see each other?",
      "What does Mulan miss while she is away? What does she find when she comes home?",
      "The story ends with two hares running side by side. What does that image make you think about Mulan and her friends?",
      "This is a retold classic. Which details feel like old folklore, and which feel new?",
    ],
    activity:
      "Write a letter from Mulan to her mother at the end of the war. Include one thing she is excited to do and one thing she is nervous about.",
  },
  {
    slug: "the-goat-who-ate-the-weather-vane",
    blurb:
      "When a goat swallows the village weather vane, the wind forgets where to go and Maple Street goes gloriously wrong.",
    questions: [
      "How does the story make a weather vane feel important? What happens to the street when the wind loses its directions?",
      "Ada and Sam use a spoon on a broom to ask the wind questions. Is this magic, cleverness or both?",
      "The wind calms when Ada asks it questions instead of shouting. Why is listening a useful way to solve a problem?",
      "Ada leaves the broken arrow with a note that apologises. How does Mr. Pritchard react, and what does that tell you about him?",
      "Ada keeps one turnip “in case of weather”. What would you keep in your pocket for an emergency, and why?",
    ],
    activity:
      "Invent a weather report for your street: tell what the wind did today, what it knocked over and what object you would ask it to follow.",
  },
  {
    slug: "the-first-night",
    blurb:
      "Nell and Tessa keep the harbour lamp alive through a storm while their father is away.",
    questions: [
      "Why does keeping the harbour light burning matter so much on the first night?",
      "Nell and Tessa have different ways of taking care of the light. What does each sister contribute?",
      "Nell falls asleep, but Tessa promises to wake her if something goes wrong. What does that promise mean?",
      "The story ends without much talk when their father comes home. Why are “Engine's fixed” and “So's the light” enough?",
      "Think of a time you were trusted with a big job. What helped you keep going?",
    ],
    activity:
      "Make a lighthouse signal chart: draw three flashes, each with a meaning of your own, and explain who should answer each one.",
  },
  {
    slug: "the-fisherman-and-his-wife",
    blurb:
      "A kind fisherman spares a talking flounder, and his wife's wishes grow bigger while the sea turns darker.",
    questions: [
      "Why does the fisherman put the flounder back? How does he feel about the fish?",
      "The sea changes as the wife asks for more. What does that change tell you about the wishes?",
      "The wife wants each new thing because it seems small at first. When has “just a little more” turned into too much?",
      "This is a retold classic from the Brothers Grimm. What would change if it happened in your town today?",
      "What would you wish for if you had one wish that could not be cleverly worded?",
    ],
    activity:
      "Make a want list: write three wishes you have, then put a star beside the one you could make happen this week without any magic.",
  },
];

export type ResolvedBookClubPick = {
  pick: BookClubPick;
  entry: Entry;
};

export function resolveBookClubPicks(entries: Entry[]): ResolvedBookClubPick[] {
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  return BOOK_CLUB_PICKS.map((pick) => {
    const entry = bySlug.get(pick.slug);
    return entry ? { pick, entry } : null;
  }).filter((item): item is ResolvedBookClubPick => item !== null);
}

function daysSinceEpoch(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Deterministic weekly pick: Monday-to-Sunday weeks, so it changes once a week. */
export function bookClubPickForDate(
  picks: readonly ResolvedBookClubPick[],
  dateKey: string,
): ResolvedBookClubPick | undefined {
  if (picks.length === 0) return undefined;
  /* 1970-01-01 was a Thursday; subtracting 4 days aligns the week to Monday. */
  const weeks = Math.floor((daysSinceEpoch(dateKey) - 4) / 7);
  const index = ((weeks % picks.length) + picks.length) % picks.length;
  return picks[index];
}

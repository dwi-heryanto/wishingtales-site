import type { Entry } from "./content.ts";
import { buildWordSearch, selectStoryWords, type WordSearch } from "./activity.ts";

/**
 * Classroom / homeschool pack mode (task 33): a printable pack for a theme or genre
 * shelf, built from the children's library. No student accounts and no saved class
 * data; the reader chooses a shelf and prints or saves a pack.
 */
export const CLASSROOM_MAX_STORIES = 5;

export type ClassroomStory = {
  slug: string;
  title: string;
  url: string;
  summary: string;
  readingTime: number;
  genre: string;
};

export type ClassroomPack = {
  id: string;
  kind: "Theme" | "Genre";
  name: string;
  intro: string;
  stories: ClassroomStory[];
  words: string[];
  search: WordSearch;
  questions: string[];
  groupActivity: string;
};

export function classroomQuestions(packName: string, firstTitle: string): string[] {
  return [
    `Before reading “${firstTitle}”, look at the cover and the title. What do you predict this ${packName.toLowerCase()} story will be about?`,
    "Who is the main character, and what do they want at the start? What gets in their way?",
    "Find one sentence that shows how a character feels without naming the feeling. Which words give it away?",
    "How does the story end? Would you have ended it differently?",
    "Which story in this pack would you read aloud next, and why?",
  ];
}

export function classroomGroupActivity(packName: string, firstTitle: string): string {
  return `Read “${firstTitle}” aloud together and pause at the scene break. Each person names one question they want answered before the group reads on. Finish by writing a one-sentence summary of the ${packName} shelf.`;
}

export function buildClassroomPack(input: {
  id: string;
  kind: "Theme" | "Genre";
  name: string;
  intro: string;
  entries: Entry[];
}): ClassroomPack | null {
  const entries = input.entries.slice(0, CLASSROOM_MAX_STORIES);
  if (entries.length === 0) return null;
  const first = entries[0];
  const words = selectStoryWords(first.body, first.title, 6);
  const search = buildWordSearch(words, 12, "classroom-" + input.id);
  return {
    id: input.id,
    kind: input.kind,
    name: input.name,
    intro: input.intro,
    stories: entries.map((entry) => ({
      slug: entry.slug,
      title: entry.title,
      url: entry.url,
      summary: entry.summary,
      readingTime: entry.readingTime,
      genre: entry.genres[0],
    })),
    words: search.words,
    search,
    questions: classroomQuestions(input.name, first.title),
    groupActivity: classroomGroupActivity(input.name, first.title),
  };
}

export function readClassroomPackId(search: string): string {
  return new URLSearchParams(search).get("pack") ?? "";
}

export function writeClassroomPackId(id: string): string {
  return new URLSearchParams({ pack: id }).toString();
}

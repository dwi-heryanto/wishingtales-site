/**
 * Local story annotations — highlights, notes and bookmarks (task 13).
 *
 * Kept in one `wt:annotations` array so a future account sync or a cross-story
 * export has a single contract. Everything here is client-safe: reads validate
 * stored JSON, writes cap the list, and storage failures (private mode, quota)
 * simply leave the UI unchanged.
 */

export const ANNOTATIONS_KEY = "wt:annotations";
export const ANNOTATIONS_EVENT = "wt:annotations-changed";
export const MAX_ANNOTATIONS = 500;
export const MAX_QUOTE_LENGTH = 1000;
export const MAX_NOTE_LENGTH = 280;

export type AnnotationKind = "highlight" | "note" | "bookmark";

export type Annotation = {
  id: string;
  slug: string;
  kind: AnnotationKind;
  quote: string;
  note: string;
  block: number;
  start: number;
  end: number;
  createdAt: number;
};

export type AnnotationInput = {
  slug: string;
  kind: AnnotationKind;
  quote: string;
  note?: string;
  block: number;
  start: number;
  end: number;
};

export type StoryExport = {
  slug: string;
  title: string;
  url: string;
};

const KINDS: readonly AnnotationKind[] = ["highlight", "note", "bookmark"];

function isAnnotation(value: unknown): value is Annotation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.slug === "string" &&
    item.slug.length > 0 &&
    typeof item.kind === "string" &&
    KINDS.includes(item.kind as AnnotationKind) &&
    typeof item.quote === "string" &&
    item.quote.length > 0 &&
    typeof item.note === "string" &&
    typeof item.block === "number" &&
    Number.isInteger(item.block) &&
    item.block >= 0 &&
    typeof item.start === "number" &&
    Number.isInteger(item.start) &&
    item.start >= 0 &&
    typeof item.end === "number" &&
    Number.isInteger(item.end) &&
    item.end >= item.start &&
    typeof item.createdAt === "number"
  );
}

function notify(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ANNOTATIONS_EVENT));
}

export function readAnnotations(): Annotation[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(ANNOTATIONS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isAnnotation).slice(-MAX_ANNOTATIONS);
  } catch {
    return [];
  }
}

function writeAnnotations(items: Annotation[]): void {
  try {
    localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify(items.slice(-MAX_ANNOTATIONS)));
  } catch {
    /* private mode or quota — annotation simply does not persist */
  }
  notify();
}

/** Document order within a story, with creation time as the tie-breaker. */
export function readStoryAnnotations(slug: string): Annotation[] {
  return readAnnotations()
    .filter((item) => item.slug === slug)
    .sort((a, b) => a.block - b.block || a.start - b.start || a.createdAt - b.createdAt);
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function rangesOverlap(
  a: Pick<Annotation, "block" | "start" | "end">,
  b: Pick<Annotation, "block" | "start" | "end">,
): boolean {
  return a.block === b.block && a.start < b.end && b.start < a.end;
}

export function addAnnotation(input: AnnotationInput): Annotation {
  const quote = input.quote.trim().slice(0, MAX_QUOTE_LENGTH);
  if (!quote) throw new Error("An annotation needs a selected passage");
  const items = readAnnotations();
  const annotation: Annotation = {
    id: newId(),
    slug: input.slug,
    kind: input.kind,
    quote,
    note: (input.note ?? "").trim().slice(0, MAX_NOTE_LENGTH),
    block: input.block,
    start: input.start,
    end: input.end,
    createdAt: Date.now(),
  };
  writeAnnotations([...items, annotation]);
  return annotation;
}

export function setAnnotationNote(id: string, note: string): Annotation | null {
  const items = readAnnotations();
  let updated: Annotation | null = null;
  const next = items.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, note: note.trim().slice(0, MAX_NOTE_LENGTH) };
    return updated;
  });
  if (!updated) return null;
  writeAnnotations(next);
  return updated;
}

export function removeAnnotation(id: string): void {
  const items = readAnnotations();
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  writeAnnotations(next);
}

export function annotationLabel(annotation: Pick<Annotation, "kind" | "note">): string {
  if (annotation.kind === "bookmark") return "Bookmark";
  if (annotation.kind === "note") return "Note";
  return annotation.note ? "Highlight + note" : "Highlight";
}

/** Download-ready JSON for one story's saved passages. */
export function annotationsToJson(story: StoryExport, annotations: Annotation[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      story,
      annotations: annotations.map(({ id, kind, quote, note, block, start, end, createdAt }) => ({
        id,
        kind,
        quote,
        note,
        block,
        start,
        end,
        createdAt: new Date(createdAt).toISOString(),
      })),
    },
    null,
    2,
  );
}

function escapeInline(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+!|])/g, "\\$1");
}

/** Download-ready Markdown for one story's saved passages. */
export function annotationsToMarkdown(story: StoryExport, annotations: Annotation[]): string {
  const lines: string[] = [
    "# WishingTales annotations",
    "",
    `**${escapeInline(story.title)}** · ${story.url}`,
    `Exported ${new Date().toISOString().slice(0, 10)}`,
    "",
  ];
  if (annotations.length === 0) {
    lines.push("_No saved passages._", "");
  }
  annotations.forEach((annotation, index) => {
    lines.push(`## ${index + 1}. ${annotationLabel(annotation)}`, "");
    for (const line of annotation.quote.split("\n")) lines.push(`> ${line}`);
    if (annotation.note) lines.push("", annotation.note);
    lines.push("", `Saved ${new Date(annotation.createdAt).toISOString().slice(0, 10)}`, "");
  });
  return lines.join("\n").trimEnd() + "\n";
}

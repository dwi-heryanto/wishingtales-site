/**
 * Local personalization tokens: `{{name}}` and `{{favourite}}` (task 28). The values
 * never leave this browser; the story HTML carries the default words and a client
 * island swaps them after hydration.
 */

export const PERSONALIZE_KEY = "wt:personalize";
export const PERSONALIZE_EVENT = "wt:personalize-changed";
export const MAX_PERSONALIZE_LENGTH = 40;

export const PERSONALIZE_DEFAULTS = {
  name: "friend",
  favourite: "favourite thing",
} as const;

export type PersonalizeValues = {
  name: string;
  favourite: string;
};

export const EMPTY_PERSONALIZE: PersonalizeValues = { name: "", favourite: "" };

export function cleanPersonalizeValue(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_PERSONALIZE_LENGTH);
}

export function parsePersonalize(raw: unknown): PersonalizeValues {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_PERSONALIZE };
  const record = raw as Record<string, unknown>;
  return {
    name: cleanPersonalizeValue(record.name),
    favourite: cleanPersonalizeValue(record.favourite),
  };
}

export function readPersonalizeValues(): PersonalizeValues {
  try {
    const raw = localStorage.getItem(PERSONALIZE_KEY);
    return raw ? parsePersonalize(JSON.parse(raw)) : { ...EMPTY_PERSONALIZE };
  } catch {
    return { ...EMPTY_PERSONALIZE };
  }
}

export function writePersonalizeValues(values: PersonalizeValues): PersonalizeValues {
  const clean = parsePersonalize(values);
  try {
    if (!clean.name && !clean.favourite) localStorage.removeItem(PERSONALIZE_KEY);
    else localStorage.setItem(PERSONALIZE_KEY, JSON.stringify(clean));
  } catch {
    /* private mode: this page still updates from the returned value */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PERSONALIZE_EVENT));
  return clean;
}

export type ResolvedPersonalize = {
  name: string;
  favourite: string;
  hasName: boolean;
  hasFavourite: boolean;
};

export function resolvePersonalize(values: PersonalizeValues): ResolvedPersonalize {
  const clean = parsePersonalize(values);
  return {
    name: clean.name || PERSONALIZE_DEFAULTS.name,
    favourite: clean.favourite || PERSONALIZE_DEFAULTS.favourite,
    hasName: clean.name.length > 0,
    hasFavourite: clean.favourite.length > 0,
  };
}

export type PersonalizeSegment =
  | { type: "text"; text: string }
  | { type: "token"; token: "name" | "favourite" };

export function splitPersonalizeTokens(text: string): PersonalizeSegment[] {
  const segments: PersonalizeSegment[] = [];
  const pattern = /\{\{\s*(name|favourite)\s*\}\}/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) segments.push({ type: "text", text: text.slice(last, match.index) });
    segments.push({ type: "token", token: match[1].toLowerCase() as "name" | "favourite" });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ type: "text", text: text.slice(last) });
  return segments;
}

export function personalizeText(text: string, values: PersonalizeValues): string {
  const resolved = resolvePersonalize(values);
  return splitPersonalizeTokens(text)
    .map((segment) => (segment.type === "text" ? segment.text : segment.token === "name" ? resolved.name : resolved.favourite))
    .join("");
}

/**
 * Local custom shelves (task 36): three reader-made lists beside favorites. Everything
 * lives in `wt:shelves`; no account and nothing uploaded.
 */
export const SHELVES_KEY = "wt:shelves";
export const SHELVES_EVENT = "wt:shelves-changed";
export const MAX_SHELF_SLUGS = 200;

export const SHELVES = [
  { id: "want", name: "Want to read", summary: "Stories to come back to." },
  { id: "again", name: "Read again", summary: "Stories worth a second visit." },
  { id: "class", name: "For the class", summary: "Stories to share with a group." },
] as const;

export type ShelfId = (typeof SHELVES)[number]["id"];
export type ShelvesState = Record<ShelfId, string[]>;

export function isShelfId(value: unknown): value is ShelfId {
  return typeof value === "string" && SHELVES.some((shelf) => shelf.id === value);
}

export function emptyShelves(): ShelvesState {
  return { want: [], again: [], class: [] };
}

export function parseShelves(raw: unknown): ShelvesState {
  const state = emptyShelves();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
  const record = raw as Record<string, unknown>;
  for (const shelf of SHELVES) {
    const value = record[shelf.id];
    if (!Array.isArray(value)) continue;
    state[shelf.id] = [
      ...new Set(value.filter((item): item is string => typeof item === "string" && item.length > 0)),
    ].slice(-MAX_SHELF_SLUGS);
  }
  return state;
}

export function readShelves(): ShelvesState {
  try {
    const raw = localStorage.getItem(SHELVES_KEY);
    return raw ? parseShelves(JSON.parse(raw)) : emptyShelves();
  } catch {
    return emptyShelves();
  }
}

export function writeShelves(state: ShelvesState): void {
  try {
    localStorage.setItem(SHELVES_KEY, JSON.stringify(parseShelves(state)));
  } catch {
    /* private mode: the in-memory view still updates */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SHELVES_EVENT));
}

export function toggleShelfSlug(state: ShelvesState, shelfId: ShelfId, slug: string): ShelvesState {
  const current = state[shelfId];
  const next = current.includes(slug)
    ? current.filter((item) => item !== slug)
    : [...current, slug].slice(-MAX_SHELF_SLUGS);
  return { ...state, [shelfId]: next };
}

export function toggleShelf(shelfId: ShelfId, slug: string): ShelvesState {
  const next = toggleShelfSlug(readShelves(), shelfId, slug);
  writeShelves(next);
  return next;
}

"use client";

import { useEffect, useState } from "react";
import {
  SHELVES,
  SHELVES_EVENT,
  SHELVES_KEY,
  emptyShelves,
  readShelves,
  toggleShelf,
  type ShelvesState,
} from "@/lib/shelves";

export function ShelfButtons({ slug }: { slug: string }) {
  const [shelves, setShelves] = useState<ShelvesState>(emptyShelves);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const sync = () => setShelves(readShelves());
    sync();
    setMounted(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHELVES_KEY) sync();
    };
    window.addEventListener(SHELVES_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SHELVES_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  if (!mounted) return null;

  return (
    <div className="shelf-buttons" role="group" aria-label="Save to a shelf">
      {SHELVES.map((shelf) => {
        const active = shelves[shelf.id].includes(slug);
        return (
          <button
            key={shelf.id}
            type="button"
            className={"shelf-button" + (active ? " shelf-button--on" : "")}
            aria-pressed={active}
            onClick={() => setShelves(toggleShelf(shelf.id, slug))}
          >
            {shelf.name}
          </button>
        );
      })}
    </div>
  );
}

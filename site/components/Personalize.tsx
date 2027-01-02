"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  EMPTY_PERSONALIZE,
  PERSONALIZE_EVENT,
  PERSONALIZE_KEY,
  parsePersonalize,
  readPersonalizeValues,
  resolvePersonalize,
  writePersonalizeValues,
  type PersonalizeValues,
} from "@/lib/personalize";

function applyToDocument(values: PersonalizeValues): void {
  const resolved = resolvePersonalize(values);
  document.querySelectorAll<HTMLElement>("[data-personalize]").forEach((element) => {
    const key = element.dataset.personalize;
    if (key !== "name" && key !== "favourite") return;
    const next = key === "name" ? resolved.name : resolved.favourite;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) nodes.push(node as Text);
    if (nodes.length === 0) element.textContent = next;
    else nodes.forEach((text, index) => (text.nodeValue = index === 0 ? next : ""));
  });
}

/** Applies saved tokens to server-rendered prose after hydration. */
export function ApplyPersonalization() {
  useEffect(() => {
    const sync = () => applyToDocument(readPersonalizeValues());
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PERSONALIZE_KEY) sync();
    };
    window.addEventListener(PERSONALIZE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PERSONALIZE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}

/** "For Sam" under the title once a name is saved; nothing otherwise. */
export function PersonalizeDedication() {
  const [name, setName] = useState("");
  useEffect(() => {
    const sync = () => setName(readPersonalizeValues().name);
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PERSONALIZE_KEY) sync();
    };
    window.addEventListener(PERSONALIZE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PERSONALIZE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return name ? <p className="reader__dedication">For {name}</p> : null;
}

/** Replaces the underlined blank on printable pages when a name is saved. */
export function PersonalizeName({ fallback = "" }: { fallback?: string }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const sync = () => setName(readPersonalizeValues().name);
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === PERSONALIZE_KEY) sync();
    };
    window.addEventListener(PERSONALIZE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PERSONALIZE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return <span className="personalize-name">{name || fallback}</span>;
}

/** The "Make it yours" panel on a story page. */
export function StoryPersonalize() {
  const [values, setValues] = useState<PersonalizeValues>({ ...EMPTY_PERSONALIZE });
  const [status, setStatus] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setValues(readPersonalizeValues());
    setMounted(true);
    const sync = () => setValues(readPersonalizeValues());
    window.addEventListener(PERSONALIZE_EVENT, sync);
    return () => window.removeEventListener(PERSONALIZE_EVENT, sync);
  }, []);

  const save = (event: FormEvent) => {
    event.preventDefault();
    const clean = parsePersonalize(values);
    writePersonalizeValues(clean);
    setValues(clean);
    setStatus(clean.name || clean.favourite ? "Saved on this device." : "Nothing to save yet.");
  };

  const clear = () => {
    writePersonalizeValues(EMPTY_PERSONALIZE);
    setValues({ ...EMPTY_PERSONALIZE });
    setStatus("Cleared.");
  };

  return (
    <details className="personalize">
      <summary className="personalize__summary">
        <span>Make it yours</span>
        <span className="personalize__note">name &amp; favourite</span>
      </summary>
      <div className="personalize__body">
        <p className="personalize__hint">
          Use a name and a favourite thing in stories with placeholders, and on your printed activity
          pack or booklet. Saved only in this browser; nothing is sent anywhere.
        </p>
        <form className="personalize__form" onSubmit={save}>
          <div className="personalize__field">
            <label htmlFor="personalize-name">Name</label>
            <input
              id="personalize-name"
              name="name"
              type="text"
              maxLength={40}
              autoComplete="off"
              value={values.name}
              onChange={(event) => {
                setValues({ ...values, name: event.target.value.slice(0, 40) });
                if (status) setStatus("");
              }}
              placeholder="e.g. Sam"
            />
          </div>
          <div className="personalize__field">
            <label htmlFor="personalize-favourite">Favourite thing</label>
            <input
              id="personalize-favourite"
              name="favourite"
              type="text"
              maxLength={40}
              autoComplete="off"
              value={values.favourite}
              onChange={(event) => {
                setValues({ ...values, favourite: event.target.value.slice(0, 40) });
                if (status) setStatus("");
              }}
              placeholder="e.g. a red kite"
            />
          </div>
          <div className="personalize__actions">
            <button type="submit" className="btn" disabled={!mounted}>
              Save
            </button>
            <button type="button" className="btn btn--quiet" onClick={clear} disabled={!mounted}>
              Clear
            </button>
          </div>
        </form>
        {status ? (
          <p className="personalize__status" role="status">
            {status}
          </p>
        ) : null}
      </div>
    </details>
  );
}

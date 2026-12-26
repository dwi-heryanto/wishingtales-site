"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  ANNOTATIONS_EVENT,
  ANNOTATIONS_KEY,
  MAX_NOTE_LENGTH,
  MAX_QUOTE_LENGTH,
  addAnnotation,
  annotationLabel,
  annotationsToJson,
  annotationsToMarkdown,
  rangesOverlap,
  readStoryAnnotations,
  removeAnnotation,
  setAnnotationNote,
  type Annotation,
  type AnnotationKind,
  type StoryExport,
} from "@/lib/annotations";
import { shareQuoteCard } from "@/lib/share-card";

type SelectionState = {
  block: number;
  start: number;
  end: number;
  quote: string;
  left: number;
  rectTop: number;
  rectBottom: number;
  headerBottom: number;
};

function toolbarStyle(selection: SelectionState, noteMode: boolean): CSSProperties {
  if (typeof window === "undefined") return {};
  if (noteMode && window.matchMedia("(max-width: 40rem)").matches) return {};
  const needed = noteMode ? 168 : 80;
  const viewportHeight = window.innerHeight;
  const spaceAbove = selection.rectTop - selection.headerBottom - 8;
  if (spaceAbove >= needed) {
    return { left: selection.left, bottom: viewportHeight - selection.rectTop + 8 };
  }
  const top = Math.min(
    Math.max(selection.rectBottom + 8, selection.headerBottom + 8),
    Math.max(selection.headerBottom + 8, viewportHeight - needed - 8),
  );
  return { left: selection.left, top };
}

function blockFor(node: Node, prose: HTMLElement): HTMLElement | null {
  const element =
    node.nodeType === Node.TEXT_NODE
      ? node.parentElement
      : node instanceof HTMLElement
        ? node
        : null;
  const block = element?.closest<HTMLElement>("[data-block]");
  if (!block || !prose.contains(block)) return null;
  const index = Number(block.dataset.block);
  return Number.isInteger(index) ? block : null;
}

function unwrapMarks(prose: HTMLElement): void {
  let marks = prose.querySelectorAll("mark.annotation-mark");
  while (marks.length > 0) {
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    }
    marks = prose.querySelectorAll("mark.annotation-mark");
  }
}

function resolveRange(block: HTMLElement, annotation: Annotation): { start: number; end: number } | null {
  const text = block.textContent ?? "";
  if (
    annotation.start >= 0 &&
    annotation.end <= text.length &&
    text.slice(annotation.start, annotation.end) === annotation.quote
  ) {
    return { start: annotation.start, end: annotation.end };
  }
  const found = text.indexOf(annotation.quote);
  if (found !== -1) return { start: found, end: found + annotation.quote.length };
  return null;
}

function wrapRange(block: HTMLElement, start: number, end: number, annotation: Annotation): void {
  if (end <= start) return;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const segments: Array<{ node: Text; from: number; to: number }> = [];
  let offset = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    const length = text.nodeValue?.length ?? 0;
    const nodeStart = offset;
    const nodeEnd = offset + length;
    offset = nodeEnd;
    if (nodeEnd <= start || nodeStart >= end) continue;
    if (text.parentElement?.closest("mark.annotation-mark")) continue;
    segments.push({ node: text, from: Math.max(0, start - nodeStart), to: Math.min(length, end - nodeStart) });
  }
  for (const segment of segments) {
    let target = segment.node;
    if (!target.parentNode) continue;
    if (segment.from > 0) target = target.splitText(segment.from);
    const remaining = segment.to - segment.from;
    if (remaining < (target.nodeValue?.length ?? 0)) target.splitText(remaining);
    const parent = target.parentNode;
    if (!parent) continue;
    const mark = document.createElement("mark");
    mark.className = "annotation-mark" + (annotation.note ? " annotation-mark--note" : "");
    mark.dataset.annotationId = annotation.id;
    parent.insertBefore(mark, target);
    mark.appendChild(target);
  }
}

function applyAnnotations(prose: HTMLElement, annotations: Annotation[]): string[] {
  unwrapMarks(prose);
  prose.querySelectorAll<HTMLElement>("[data-block]").forEach((block) => block.classList.remove("annotation-bookmark"));
  const invalid: string[] = [];
  for (const annotation of annotations) {
    const block = prose.querySelector<HTMLElement>(`[data-block="${annotation.block}"]`);
    if (!block) {
      invalid.push(annotation.id);
      continue;
    }
    const resolved = resolveRange(block, annotation);
    if (!resolved) {
      invalid.push(annotation.id);
      continue;
    }
    if (annotation.kind === "bookmark") {
      block.classList.add("annotation-bookmark");
      continue;
    }
    wrapRange(block, resolved.start, resolved.end, annotation);
  }
  return invalid;
}

function captureSelection(prose: HTMLElement): SelectionState | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!prose.contains(range.commonAncestorContainer)) return null;
  const startBlock = blockFor(range.startContainer, prose);
  const endBlock = blockFor(range.endContainer, prose);
  if (!startBlock || !endBlock || startBlock !== endBlock) return null;

  const before = document.createRange();
  before.selectNodeContents(startBlock);
  before.setEnd(range.startContainer, range.startOffset);
  const through = document.createRange();
  through.selectNodeContents(startBlock);
  through.setEnd(range.endContainer, range.endOffset);
  const text = startBlock.textContent ?? "";
  let start = Math.max(0, Math.min(before.toString().length, text.length));
  let end = Math.max(start, Math.min(through.toString().length, text.length));
  if (end === start) return null;
  let quote = text.slice(start, end);
  if (!quote.trim()) return null;
  const leading = quote.length - quote.trimStart().length;
  start += leading;
  quote = quote.trimEnd();
  if (quote.length > MAX_QUOTE_LENGTH) quote = quote.slice(0, MAX_QUOTE_LENGTH);
  end = start + quote.length;
  if (!quote) return null;

  const rect = range.getBoundingClientRect();
  const center = rect.left + rect.width / 2;
  /* 184px leaves room for the four toolbar actions plus an 8px margin each side. */
  const half = Math.min(184, Math.max(80, window.innerWidth / 2 - 4));
  const left = Math.min(Math.max(center, half), Math.max(half, window.innerWidth - half));
  const headerBottom = document.querySelector(".header")?.getBoundingClientRect().bottom ?? 0;
  return {
    block: Number(startBlock.dataset.block),
    start,
    end,
    quote,
    left,
    rectTop: rect.top,
    rectBottom: rect.bottom,
    headerBottom,
  };
}

/**
 * Story annotations (task 13): select prose to highlight, add a note, or bookmark a
 * passage. Everything is local-first (`wt:annotations`) and exportable as Markdown or
 * JSON. The prose itself stays server-rendered; this island decorates its `[data-block]`
 * elements after hydration and never re-renders their text.
 */
export function StoryAnnotations({ slug, title, url }: { slug: string; title: string; url: string }) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [orphanIds, setOrphanIds] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [noteMode, setNoteMode] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editError, setEditError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const editRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const refresh = () => setAnnotations(readStoryAnnotations(slug));
    const initial = readStoryAnnotations(slug);
    setAnnotations(initial);
    if (initial.length > 0) setPanelOpen(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === ANNOTATIONS_KEY) refresh();
    };
    window.addEventListener(ANNOTATIONS_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(ANNOTATIONS_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug]);

  useEffect(() => {
    const prose = document.querySelector<HTMLElement>("[data-story-prose]");
    if (!prose) return;
    const invalid = applyAnnotations(prose, annotations);
    setOrphanIds((previous) =>
      previous.length === invalid.length && previous.every((id, index) => id === invalid[index]) ? previous : invalid,
    );
  }, [annotations, slug]);

  useEffect(() => {
    const prose = document.querySelector<HTMLElement>("[data-story-prose]");
    if (!prose) return;
    let timer = 0;
    let lastKey = "";
    const insideToolbar = () => {
      const active = document.activeElement;
      return active instanceof Element && active.closest(".selection-bar") !== null;
    };
    const update = () => {
      if (insideToolbar()) return;
      const next = captureSelection(prose);
      if (!next) {
        setSelection((previous) => (previous ? null : previous));
        return;
      }
      const key = `${next.block}:${next.start}:${next.end}`;
      if (key !== lastKey) {
        lastKey = key;
        setNoteMode(false);
        setNoteDraft("");
        setError("");
        setShareStatus("");
      }
      setSelection(next);
    };
    const schedule = () => {
      if (insideToolbar()) return;
      window.clearTimeout(timer);
      /* A short settle gives a tap on the selection bar time to run before a browser's
         collapsed-selection event clears it (mobile selection handles are noisy). */
      timer = window.setTimeout(update, 120);
    };
    const hide = () => {
      if (insideToolbar()) return;
      window.clearTimeout(timer);
      setSelection(null);
    };
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [slug]);

  useEffect(() => {
    if (noteMode) noteRef.current?.focus();
  }, [noteMode]);

  useEffect(() => {
    if (editingId) editRef.current?.focus();
  }, [editingId]);

  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.getSelection()?.removeAllRanges();
      setSelection(null);
      setNoteMode(false);
      setNoteDraft("");
      setError("");
      setShareStatus("");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selection]);

  function finishSelection() {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
    setNoteMode(false);
    setNoteDraft("");
    setError("");
    setShareStatus("");
  }

  async function shareSelection() {
    if (!selection) return;
    setSharing(true);
    setShareStatus("Making the card…");
    try {
      const result = await shareQuoteCard({ slug, title, quote: selection.quote });
      setShareStatus(
        result === "shared"
          ? "Share sheet opened."
          : result === "cancelled"
            ? ""
            : "Quote card saved as PNG.",
      );
    } catch {
      setShareStatus("Could not make the card. Try a screenshot or copy the quote instead.");
    } finally {
      setSharing(false);
    }
  }

  function rejectsOverlap(next: SelectionState, kind: AnnotationKind): boolean {
    const prose = document.querySelector<HTMLElement>("[data-story-prose]");
    const existing = readStoryAnnotations(slug);
    for (const item of existing) {
      const block = prose?.querySelector<HTMLElement>(`[data-block="${item.block}"]`);
      const resolved = block ? resolveRange(block, item) : null;
      if (!resolved) continue;
      const range = { block: item.block, start: resolved.start, end: resolved.end };
      if (kind !== "bookmark") {
        if (item.kind !== "bookmark" && rangesOverlap(range, next)) {
          setError("That passage is already highlighted.");
          return true;
        }
      } else if (item.kind === "bookmark" && rangesOverlap(range, next)) {
        setError("That passage is already bookmarked.");
        return true;
      }
    }
    return false;
  }

  function addFromSelection(kind: "highlight" | "bookmark") {
    if (!selection || rejectsOverlap(selection, kind)) return;
    addAnnotation({
      slug,
      kind,
      quote: selection.quote,
      block: selection.block,
      start: selection.start,
      end: selection.end,
    });
    setPanelOpen(true);
    finishSelection();
  }

  function saveSelectionNote(event: FormEvent) {
    event.preventDefault();
    const note = noteDraft.trim();
    if (!note) {
      setError("Write a note first.");
      return;
    }
    if (!selection || rejectsOverlap(selection, "note")) return;
    addAnnotation({
      slug,
      kind: "note",
      quote: selection.quote,
      note,
      block: selection.block,
      start: selection.start,
      end: selection.end,
    });
    setPanelOpen(true);
    finishSelection();
  }

  function beginEdit(annotation: Annotation) {
    setEditingId(annotation.id);
    setEditDraft(annotation.note);
    setEditError("");
  }

  function closeEdit(id: string) {
    setEditingId(null);
    setEditError("");
    window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(`[data-annotation-id="${id}"] [data-note-action]`)
        ?.focus();
    });
  }

  function saveEdit(event: FormEvent, id: string) {
    event.preventDefault();
    const item = annotations.find((annotation) => annotation.id === id);
    if (item?.kind === "note" && !editDraft.trim()) {
      setEditError("Write a note, or delete this annotation instead.");
      return;
    }
    setAnnotationNote(id, editDraft);
    closeEdit(id);
  }

  function jumpTo(annotation: Annotation) {
    const block = document.querySelector<HTMLElement>(
      `[data-story-prose] [data-block="${annotation.block}"]`,
    );
    if (!block) return;
    const reduce =
      document.documentElement.getAttribute("data-reduce-motion") === "on" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    block.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    block.classList.add("annotation-flash");
    window.setTimeout(() => block.classList.remove("annotation-flash"), 1200);
  }

  function download(format: "md" | "json") {
    const story: StoryExport = {
      slug,
      title,
      url: typeof window === "undefined" ? url : new URL(url, window.location.origin).href,
    };
    const content = format === "json" ? annotationsToJson(story, annotations) : annotationsToMarkdown(story, annotations);
    const blob = new Blob([content], {
      type: format === "json" ? "application/json;charset=utf-8" : "text/markdown;charset=utf-8",
    });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `${slug}-annotations.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <>
      <details
        className="annotations"
        open={panelOpen}
        onToggle={(event) => setPanelOpen(event.currentTarget.open)}
      >
        <summary className="annotations__summary">
          <span>Quotes &amp; notes</span>
          <span className="annotations__count">{annotations.length}</span>
        </summary>
        <div className="annotations__body">
          <p className="annotations__hint">
            Select a passage in the story to highlight it, add a note, or bookmark it. Saved on this device only.
          </p>
          {annotations.length === 0 ? (
            <p className="annotations__empty">No saved passages yet.</p>
          ) : (
            <ol className="annotations__list">
              {annotations.map((annotation) => {
                const orphan = orphanIds.includes(annotation.id);
                const snippet = annotation.quote.slice(0, 50);
                return (
                  <li
                    key={annotation.id}
                    data-annotation-id={annotation.id}
                    className={"annotations__item" + (orphan ? " annotations__item--orphan" : "")}
                  >
                    <div className="annotations__item-head">
                      <span className="annotations__kind">{annotationLabel(annotation)}</span>
                      <button
                        type="button"
                        className="control control--text"
                        disabled={orphan}
                        aria-label={`Go to: ${snippet}`}
                        onClick={() => jumpTo(annotation)}
                      >
                        Go to
                      </button>
                    </div>
                    <blockquote className="annotations__quote">{annotation.quote}</blockquote>
                    {orphan ? (
                      <p className="annotations__note">This passage no longer matches the story text.</p>
                    ) : null}
                    {editingId === annotation.id ? (
                      <form className="annotations__edit" onSubmit={(event) => saveEdit(event, annotation.id)}>
                        <label className="annotations__label" htmlFor={`annotation-note-${annotation.id}`}>
                          Note
                        </label>
                        <textarea
                          ref={editRef}
                          id={`annotation-note-${annotation.id}`}
                          value={editDraft}
                          onChange={(event) => {
                            setEditDraft(event.target.value);
                            if (editError) setEditError("");
                          }}
                          aria-invalid={editError ? "true" : undefined}
                          aria-describedby={editError ? `annotation-note-error-${annotation.id}` : undefined}
                          maxLength={MAX_NOTE_LENGTH}
                          rows={2}
                          placeholder="Write a short note..."
                        />
                        {editError ? (
                          <p className="annotations__error" id={`annotation-note-error-${annotation.id}`} role="alert">
                            {editError}
                          </p>
                        ) : null}
                        <div className="annotations__actions">
                          <button type="submit" className="control control--text">
                            Save note
                          </button>
                          <button
                            type="button"
                            className="control control--text"
                            onClick={() => closeEdit(annotation.id)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {annotation.note ? <p className="annotations__note">{annotation.note}</p> : null}
                        <div className="annotations__actions">
                          <button
                            type="button"
                            className="control control--text"
                            data-note-action=""
                            aria-label={`${annotation.note ? "Edit note" : "Add note"} to: ${snippet}`}
                            onClick={() => beginEdit(annotation)}
                          >
                            {annotation.note ? "Edit note" : "Add note"}
                          </button>
                          <button
                            type="button"
                            className="control control--text"
                            aria-label={`Delete annotation: ${snippet}`}
                            onClick={() => removeAnnotation(annotation.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="annotations__export">
            <button
              type="button"
              className="control control--text"
              disabled={annotations.length === 0}
              onClick={() => download("md")}
            >
              Export Markdown
            </button>
            <button
              type="button"
              className="control control--text"
              disabled={annotations.length === 0}
              onClick={() => download("json")}
            >
              Export JSON
            </button>
          </div>
        </div>
      </details>

      {selection ? (
        <div
          className={"selection-bar" + (noteMode ? " selection-bar--note" : "")}
          style={toolbarStyle(selection, noteMode)}
          role="group"
          aria-label={noteMode ? "Note on the selected passage" : "Passage actions"}
          onMouseDown={(event) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest("textarea, input, label")) return;
            event.preventDefault();
          }}
        >
          {noteMode ? (
            <form className="selection-bar__note" aria-label="Add a note to the selected passage" onSubmit={saveSelectionNote}>
              <label className="selection-bar__label" htmlFor="selection-note">
                Note
              </label>
              <textarea
                ref={noteRef}
                id="selection-note"
                value={noteDraft}
                onChange={(event) => {
                  setNoteDraft(event.target.value);
                  if (error) setError("");
                }}
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "selection-note-error" : undefined}
                maxLength={MAX_NOTE_LENGTH}
                rows={2}
                placeholder="Write a short note..."
              />
              {error ? (
                <p className="selection-bar__error" id="selection-note-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="selection-bar__actions">
                <button type="submit" className="control control--text">
                  Save note
                </button>
                <button
                  type="button"
                  className="control control--text"
                  onClick={() => {
                    setNoteMode(false);
                    setNoteDraft("");
                    setError("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <button
                type="button"
                className="control control--text"
                onClick={() => addFromSelection("highlight")}
              >
                Highlight
              </button>
              <button
                type="button"
                className="control control--text"
                onClick={() => {
                  setNoteMode(true);
                  setError("");
                }}
              >
                Add note
              </button>
              <button
                type="button"
                className="control control--text"
                onClick={() => addFromSelection("bookmark")}
              >
                Bookmark
              </button>
              <button
                type="button"
                className="control control--text"
                onClick={shareSelection}
                disabled={sharing}
              >
                Share
              </button>
              {shareStatus ? (
                <p className="selection-bar__status" role="status">
                  {shareStatus}
                </p>
              ) : null}
              {error ? (
                <p className="selection-bar__error" role="alert">
                  {error}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </>
  );
}

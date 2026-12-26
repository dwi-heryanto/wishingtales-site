"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_RECORDING_MS,
  deleteRecording,
  formatRecordingDuration,
  formatRecordingSize,
  listRecordings,
  pickRecordingMimeType,
  saveRecording,
  type RecordingMeta,
} from "@/lib/recordings";

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

type Item = { meta: RecordingMeta; url: string };

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

export function ReadAloudRecorder({ slug, title }: { slug: string; title: string }) {
  const [mounted, setMounted] = useState(false);
  const [supported, setSupported] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const itemsRef = useRef<Item[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    setMounted(true);
    setSupported(
      typeof MediaRecorder !== "undefined" &&
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia),
    );
    let cancelled = false;
    listRecordings(slug)
      .then((stored) => {
        if (cancelled) return;
        setItems(stored.map((item) => ({ meta: item.meta, url: URL.createObjectURL(item.blob) })));
      })
      .catch(() => {
        /* storage unavailable: the recorder still shows the empty state */
      });
    return () => {
      cancelled = true;
      if (tickRef.current !== null) window.clearInterval(tickRef.current);
      if (autoStopRef.current !== null) window.clearTimeout(autoStopRef.current);
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      for (const item of itemsRef.current) URL.revokeObjectURL(item.url);
    };
  }, [slug]);

  const clearTimers = () => {
    if (tickRef.current !== null) window.clearInterval(tickRef.current);
    if (autoStopRef.current !== null) window.clearTimeout(autoStopRef.current);
    tickRef.current = null;
    autoStopRef.current = null;
  };

  const start = async () => {
    setError("");
    setStatus("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Recording is not supported in this browser.");
      return;
    }
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickRecordingMimeType(
        (candidate) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(candidate),
      );
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        clearTimers();
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        setError("Recording stopped unexpectedly. Try again.");
      };
      recorder.onstop = async () => {
        clearTimers();
        const durationMs = Date.now() - startedAtRef.current;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mime || "audio/webm" });
        chunksRef.current = [];
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        setElapsedMs(durationMs);
        if (blob.size === 0) {
          setError("No audio was captured. Try again.");
          setStatus("");
          return;
        }
        const meta: RecordingMeta = {
          id: newId(),
          slug,
          title,
          createdAt: Date.now(),
          durationMs,
          mime: blob.type,
          size: blob.size,
        };
        try {
          await saveRecording(meta, blob);
          const url = URL.createObjectURL(blob);
          setItems((previous) => [{ meta, url }, ...previous]);
          setStatus("Recording saved on this device.");
        } catch {
          setError("Could not save the recording in this browser. Storage may be full or blocked.");
          setStatus("");
        }
      };
      recorder.start();
      startedAtRef.current = Date.now();
      setElapsedMs(0);
      setRecording(true);
      setStatus("Recording… read the story aloud.");
      tickRef.current = window.setInterval(() => setElapsedMs(Date.now() - startedAtRef.current), 200);
      autoStopRef.current = window.setTimeout(() => {
        if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      }, MAX_RECORDING_MS);
    } catch (caught) {
      const name = caught instanceof DOMException ? caught.name : "";
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone permission was blocked. Allow it in your browser settings, or skip recording."
          : "No microphone is available right now. Check that one is connected and try again.",
      );
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    } finally {
      setStarting(false);
    }
  };

  const stop = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const remove = async (item: Item) => {
    setError("");
    try {
      await deleteRecording(item.meta.id);
      URL.revokeObjectURL(item.url);
      setItems((previous) => previous.filter((candidate) => candidate.meta.id !== item.meta.id));
      setStatus("Recording deleted.");
    } catch {
      setError("Could not delete that recording.");
    }
  };

  return (
    <details className="recorder">
      <summary className="recorder__summary">
        <span>Read-to-me practice</span>
        <span className="recorder__count">{items.length}</span>
      </summary>
      <div className="recorder__body">
        <p className="recorder__hint">
          Read a page aloud, record it and listen back. Recordings stay on this device and are never
          uploaded.
        </p>
        {mounted && !supported ? (
          <p className="recorder__note">This browser cannot record audio, but you can still read aloud.</p>
        ) : null}
        {mounted && supported ? (
          <>
            <div className="recorder__controls">
              {recording ? (
                <button type="button" className="btn btn--primary" onClick={stop}>
                  Stop recording
                </button>
              ) : (
                <button type="button" className="btn" onClick={start} disabled={starting}>
                  {starting ? "Starting microphone…" : "Start recording"}
                </button>
              )}
              {recording ? (
                <span className="recorder__timer">{formatRecordingDuration(elapsedMs)}</span>
              ) : null}
              {status ? (
                <span className="recorder__status" role="status">
                  {status}
                </span>
              ) : null}
            </div>
            {error ? (
              <p className="recorder__error" role="alert">
                {error}
              </p>
            ) : null}
            {items.length === 0 ? (
              <p className="recorder__empty">No recordings yet.</p>
            ) : (
              <ul className="recorder__list">
                {items.map((item) => {
                  const label = DATE_TIME.format(new Date(item.meta.createdAt));
                  return (
                    <li className="recorder__item" key={item.meta.id}>
                      <div className="recorder__item-head">
                        <span className="recorder__item-title">{label}</span>
                        <span className="recorder__item-meta">
                          {formatRecordingDuration(item.meta.durationMs)} · {formatRecordingSize(item.meta.size)}
                        </span>
                      </div>
                      <audio controls preload="metadata" src={item.url} aria-label={`Recording from ${label}`} />
                      <div className="recorder__item-actions">
                        <button
                          type="button"
                          className="btn btn--quiet"
                          aria-label={`Delete recording from ${label}`}
                          onClick={() => remove(item)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </details>
  );
}

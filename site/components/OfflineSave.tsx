"use client";

import { useEffect, useState } from "react";
import {
  OFFLINE_EVENT,
  OFFLINE_KEY,
  isStoryOffline,
  removeStoryOffline,
  saveStoryOffline,
} from "@/lib/offline";

/**
 * Save this story (and, when narrated, its MP3) into Cache Storage so the service
 * worker can serve it without a connection. Everything stays on the device.
 */
export function OfflineSave({
  slug,
  title,
  url,
  audioUrl,
}: {
  slug: string;
  title: string;
  url: string;
  audioUrl?: string;
}) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setMessage("");
    const sync = () => setSaved(isStoryOffline(slug));
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === OFFLINE_KEY) sync();
    };
    window.addEventListener(OFFLINE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(OFFLINE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug]);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (saved) {
        await removeStoryOffline(slug);
        setSaved(false);
        setMessage("Removed from offline stories.");
      } else {
        await saveStoryOffline({ slug, title, url, audioUrl });
        setSaved(true);
        setMessage(audioUrl ? "Saved with narration for offline reading." : "Saved for offline reading.");
      }
    } catch (error) {
      if (saved) setMessage("Could not remove the offline copy.");
      else if (error instanceof DOMException && error.name === "QuotaExceededError") {
        setMessage("There isn’t enough space to save this story offline.");
      } else {
        setMessage("Could not save offline. Try again while online.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="offline">
      <button type="button" className="btn btn--quiet offline__button" aria-busy={busy} onClick={() => void toggle()}>
        {busy ? "Saving…" : saved ? "Remove offline copy" : "Save offline"}
      </button>
      <p className="offline__status" role="status">
        {message || (saved ? "This story is available offline." : "Save this story to read it without a connection.")}
      </p>
    </div>
  );
}

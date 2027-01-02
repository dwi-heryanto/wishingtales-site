/**
 * Local read-aloud recordings (task 31): metadata helpers plus a tiny IndexedDB store.
 * Blobs stay on the device; nothing here touches the network or the account API.
 */

export const RECORDINGS_DB = "wt-recordings";
export const RECORDINGS_STORE = "recordings";
export const MAX_RECORDING_MS = 5 * 60 * 1000;
export const RECORDING_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export type RecordingMeta = {
  id: string;
  slug: string;
  title: string;
  createdAt: number;
  durationMs: number;
  mime: string;
  size: number;
};

export type StoredRecording = { meta: RecordingMeta; blob: Blob };

export function formatRecordingDuration(durationMs: number): string {
  const total = durationMs <= 0 ? 0 : Math.max(1, Math.round(durationMs / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function pickRecordingMimeType(isSupported: (mime: string) => boolean): string | undefined {
  return RECORDING_MIME_CANDIDATES.find((mime) => isSupported(mime));
}

export function formatRecordingSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function parseRecordingMeta(value: unknown): RecordingMeta | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id) return null;
  if (typeof item.slug !== "string" || !item.slug) return null;
  if (typeof item.title !== "string" || !item.title) return null;
  if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt)) return null;
  if (typeof item.durationMs !== "number" || !Number.isFinite(item.durationMs) || item.durationMs < 0) return null;
  if (typeof item.mime !== "string") return null;
  if (typeof item.size !== "number" || !Number.isFinite(item.size) || item.size < 0) return null;
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    createdAt: item.createdAt,
    durationMs: item.durationMs,
    mime: item.mime,
    size: item.size,
  };
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable"));
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>();
  const request = indexedDB.open(RECORDINGS_DB, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(RECORDINGS_STORE)) {
      db.createObjectStore(RECORDINGS_STORE, { keyPath: "id" });
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error("IndexedDB could not open"));
  return promise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  return promise;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  transaction.oncomplete = () => resolve();
  transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
  transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  return promise;
}

function parseRecord(value: unknown): StoredRecording | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const meta = parseRecordingMeta(record);
  if (!meta || !(record.blob instanceof Blob)) return null;
  return { meta, blob: record.blob };
}

export async function listRecordings(slug: string): Promise<StoredRecording[]> {
  const db = await openDb();
  try {
    const transaction = db.transaction(RECORDINGS_STORE, "readonly");
    const records = await requestResult(transaction.objectStore(RECORDINGS_STORE).getAll());
    return records
      .map(parseRecord)
      .filter((item): item is StoredRecording => item !== null && item.meta.slug === slug)
      .sort((a, b) => b.meta.createdAt - a.meta.createdAt);
  } finally {
    db.close();
  }
}

export async function saveRecording(meta: RecordingMeta, blob: Blob): Promise<void> {
  const clean = parseRecordingMeta(meta);
  if (!clean) throw new Error("Invalid recording metadata");
  const db = await openDb();
  try {
    const transaction = db.transaction(RECORDINGS_STORE, "readwrite");
    transaction.objectStore(RECORDINGS_STORE).put({ ...clean, blob });
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb();
  try {
    const transaction = db.transaction(RECORDINGS_STORE, "readwrite");
    transaction.objectStore(RECORDINGS_STORE).delete(id);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

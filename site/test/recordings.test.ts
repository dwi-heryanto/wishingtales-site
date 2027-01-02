import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_RECORDING_MS,
  formatRecordingDuration,
  formatRecordingSize,
  parseRecordingMeta,
  pickRecordingMimeType,
} from "../lib/recordings.ts";

test("recording durations read as minutes and seconds", () => {
  assert.equal(formatRecordingDuration(0), "0:00");
  assert.equal(formatRecordingDuration(400), "0:01");
  assert.equal(formatRecordingDuration(59_400), "0:59");
  assert.equal(formatRecordingDuration(60_000), "1:00");
  assert.equal(formatRecordingDuration(MAX_RECORDING_MS), "5:00");
});

test("recording sizes read in bytes below a kilobyte and KB above", () => {
  assert.equal(formatRecordingSize(512), "512 B");
  assert.equal(formatRecordingSize(4096), "4 KB");
});

test("the recorder picks the first supported MIME type", () => {
  assert.equal(pickRecordingMimeType((mime) => mime === "audio/webm"), "audio/webm");
  assert.equal(
    pickRecordingMimeType((mime) => mime === "audio/webm;codecs=opus" || mime === "audio/webm"),
    "audio/webm;codecs=opus",
  );
  assert.equal(pickRecordingMimeType(() => false), undefined);
});

test("stored recording metadata is validated before display", () => {
  const meta = {
    id: "r1",
    slug: "the-first-lantern",
    title: "The First Lantern",
    createdAt: 1_700_000_000_000,
    durationMs: 12_300,
    mime: "audio/webm",
    size: 4096,
  };
  assert.deepEqual(parseRecordingMeta(meta), meta);
  assert.equal(parseRecordingMeta({ ...meta, durationMs: -1 }), null);
  assert.equal(parseRecordingMeta({ ...meta, slug: "" }), null);
  assert.equal(parseRecordingMeta({ ...meta, size: "big" }), null);
  assert.equal(parseRecordingMeta(null), null);
});

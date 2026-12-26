import assert from "node:assert/strict";
import test from "node:test";
import { buildMergePreview, describeLocalReading } from "../lib/merge-preview.ts";

test("the preview compares device and account without deciding the merge", () => {
  const preview = buildMergePreview(
    {
      "map": { pct: 60 },
      "done": { pct: 100 },
      "barely": { pct: 0 },
    },
    ["map", "done"],
    {
      progress: {
        "map": { position: 0.4, completed: false },
        "other": { position: 0.5, completed: false },
        "finished": { position: 1, completed: true },
      },
      favorites: ["map", "other"],
    },
  );

  assert.deepEqual(preview.local, { favorites: 2, inProgress: 1 });
  assert.deepEqual(preview.account, { favorites: 2, inProgress: 2 });
  assert.deepEqual(preview.merged, { favorites: 3, inProgress: 2 });
});

test("the furthest position wins in the merged in-progress count", () => {
  const preview = buildMergePreview(
    { "a": { pct: 96 }, "b": { pct: 10 } },
    [],
    {
      progress: {
        "a": { position: 0.2, completed: false },
        "b": { position: 0.95, completed: false },
        "c": { position: 0.5, completed: false },
      },
      favorites: [],
    },
  );
  assert.equal(preview.local.inProgress, 1, "b is open on the device");
  assert.equal(preview.account?.inProgress, 2, "a and c are open on the account");
  assert.equal(preview.merged?.inProgress, 1, "only c stays open after the merge");
});

test("missing account state is not shown as a merged total", () => {
  const preview = buildMergePreview({ a: { pct: 50 } }, ["a"], null);
  assert.deepEqual(preview.local, { favorites: 1, inProgress: 1 });
  assert.equal(preview.account, null);
  assert.equal(preview.merged, null);
});

test("the guest form names one, many and nothing on this device", () => {
  assert.equal(describeLocalReading({ favorites: 0, inProgress: 0 }), null);
  assert.equal(describeLocalReading({ favorites: 1, inProgress: 1 }), "This device has 1 saved story and 1 story in progress.");
  assert.equal(describeLocalReading({ favorites: 3, inProgress: 0 }), "This device has 3 saved stories.");
  assert.equal(describeLocalReading({ favorites: 0, inProgress: 2 }), "This device has 2 stories in progress.");
});

test("95% and completed entries stay out of the in-progress counts", () => {
  const preview = buildMergePreview(
    { "almost": { pct: 95 }, "open": { pct: 30 } },
    ["almost", "almost", "open"],
    {
      progress: {
        "almost": { position: 0.1, completed: false },
        "done": { position: 0.1, completed: true },
        "edge": { position: 0.95, completed: false },
      },
      favorites: ["almost", "done", "done"],
    },
  );
  assert.deepEqual(preview.local, { favorites: 2, inProgress: 1 });
  assert.deepEqual(preview.account, { favorites: 2, inProgress: 1 });
  assert.deepEqual(preview.merged, { favorites: 3, inProgress: 1 });
});

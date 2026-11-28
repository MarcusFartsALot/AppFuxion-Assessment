import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  decodeFeed,
  highFailure,
  initial,
  project,
  reduce,
} from "./monitorModel.ts";
const feed = JSON.parse(
  readFileSync(new URL("./feeds/atlas.json", import.meta.url)),
);
test("decode validates tenant, text and numeric bounds", () => {
  assert.equal(decodeFeed(feed, "atlas").length, 2);
  assert.throws(() => decodeFeed(feed, "orbit"));
  for (const value of [
    { total: -1 },
    { body: null },
    { secondsPerAttempt: 0 },
    { failureRate: 2 },
  ]) {
    assert.throws(() =>
      decodeFeed(
        { ...feed, scenarios: [{ ...feed.scenarios[0], ...value }] },
        "atlas",
      ),
    );
  }
});
test("a failure alert requires more than twenty percent of settled deliveries", () => {
  const items = project("atlas", decodeFeed(feed, "atlas"), 0);
  assert(items.some(highFailure));
  assert(!highFailure({ sent: 4, failed: 1 }));
  assert(!highFailure({ sent: 0, failed: 0 }));
});
test("a silent data update preserves preview and manual refresh state", () => {
  const items = project("atlas", decodeFeed(feed, "atlas"), 0);
  const state = reduce(initial, { type: "preview", campaign: items[0] });
  const next = reduce(state, { type: "data", items, updated: 1 });
  assert.equal(next.preview, items[0]);
  assert.equal(next.pulling, false);
  assert.equal(reduce(next, { type: "pull" }).pulling, true);
  assert.equal(
    reduce(next, { type: "settled", error: "offline" }).error,
    "offline",
  );
});

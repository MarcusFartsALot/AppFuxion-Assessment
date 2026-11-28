import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { campaignDetail, createCampaign, listCampaigns } from "../src/campaigns.ts";

class MemoryStorage {
  getItem(key) { return this[key] ?? null; }
  setItem(key, value) { this[key] = value; }
}
beforeEach(() => Object.defineProperty(globalThis, "localStorage", {
  configurable: true, value: new MemoryStorage(),
}));

const draft = { name: "Launch", channel: "PUSH", template: "Hello", scheduled: 600 };

test("scheduled and retried deliveries reconcile across minute boundaries", t => {
  let now = 590;
  t.mock.method(Date, "now", () => now * 1000);
  const id = createCampaign("orbit", draft, 25);
  const detail = () => campaignDetail("orbit", id);
  assert.equal(detail().status, "SCHEDULED");
  now = 610;
  assert.equal(detail().sent, 4);
  assert.equal(detail().retryQueue, 1);
  now = 660;
  const final = detail();
  assert.equal(final.status, "FAILED");
  assert.equal(final.sent, 24);
  assert.equal(final.failed, 1);
  assert.equal(final.pending, 0);
  assert.equal(final.minutes.reduce((sum, m) => sum + m.attempts, 0), 30);
  assert.equal(final.minutes.reduce((sum, m) => sum + m.sent, 0), final.sent);
});

test("workspace, search and status filters apply before pagination", () => {
  const future = { ...draft, scheduled: Date.now() / 1000 + 3600 };
  for (let i = 0; i < 11; i++) createCampaign("orbit", future, 3);
  const atlasId = createCampaign("atlas", future, 3);
  createCampaign("orbit", { ...future, name: "Other" }, 3);
  assert.throws(() => campaignDetail("orbit", atlasId));
  assert.equal(listCampaigns("orbit", "LAUNCH", "SCHEDULED", 1).hasMore, true);
  assert.equal(listCampaigns("orbit", "launch", "SCHEDULED", 2).items.length, 1);
  assert.equal(listCampaigns("orbit", "", "COMPLETED", 1).items.length, 0);
});

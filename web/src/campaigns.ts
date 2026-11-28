export type Channel = "EMAIL" | "SMS" | "PUSH";
export type CampaignDraft = {
  name: string;
  channel: Channel;
  template: string;
  scheduled: number;
};
type SavedCampaign = CampaignDraft & {
  tenant: string;
  id: string;
  created: number;
  total: number;
};

const keyPrefix = (tenant: string) => "dispatch.web.v1." + tenant + ".";
const secondsNow = () => Math.floor(Date.now() / 1000);

function save(campaign: SavedCampaign) {
  try {
    localStorage.setItem(
      keyPrefix(campaign.tenant) + campaign.id,
      JSON.stringify(campaign),
    );
  } catch {
    throw new Error(
      "Could not save the campaign. Check available browser storage.",
    );
  }
}

function seedAtlas(tenant: string) {
  if (
    tenant !== "atlas" ||
    localStorage.getItem(keyPrefix(tenant) + "atlas-welcome")
  )
    return;
  const start = secondsNow() - 240;
  save({
    tenant,
    id: "atlas-welcome",
    name: "Welcome series",
    channel: "EMAIL",
    template: "Welcome aboard! Your account is ready.",
    created: start,
    scheduled: start,
    total: 600,
  });
}

export function createCampaign(
  tenant: string,
  draft: CampaignDraft,
  total: number,
) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  save({ ...draft, tenant, total, id, created: secondsNow() });
  return id;
}

// One simulated first attempt every two seconds. Every fifth attempt times out
// and gets a retry ten seconds later. Every fifth retry fails permanently.
function counts(c: SavedCampaign, time: number) {
  const attemptedBy = (t: number) =>
    Math.max(0, Math.min(c.total, Math.floor((t - c.scheduled) / 2)));
  const first = attemptedBy(time);
  const timeouts = Math.floor(first / 5);
  const retries = Math.floor(attemptedBy(time - 10) / 5);
  const failed = Math.floor(retries / 5);
  return {
    sent: first - timeouts + retries - failed,
    failed,
    attempts: first + retries,
    retryQueue: timeouts - retries,
    pending: c.total - first + timeouts - retries,
    timeouts,
  };
}

function summary(c: SavedCampaign, now: number) {
  const totals = counts(c, now);
  const status =
    now < c.scheduled
      ? "SCHEDULED"
      : totals.pending
        ? "RUNNING"
        : totals.failed
          ? "FAILED"
          : "COMPLETED";
  return { ...c, ...totals, status };
}

export function listCampaigns(
  tenant: string,
  search: string,
  status: string,
  page: number,
) {
  seedAtlas(tenant);
  const now = secondsNow();
  const query = search.trim().toLowerCase();
  const campaigns = Object.keys(localStorage)
    .filter((key) => key.startsWith(keyPrefix(tenant)))
    .map((key) => summary(JSON.parse(localStorage.getItem(key)!), now))
    .filter(
      (c) =>
        (!status || c.status === status) &&
        (c.name.toLowerCase().includes(query) || c.id.includes(query)),
    )
    .sort((a, b) => b.created - a.created || a.id.localeCompare(b.id));
  const offset = (page - 1) * 10;
  return {
    matches: campaigns.length,
    items: campaigns.slice(offset, offset + 10),
    hasMore: campaigns.length > offset + 10,
  };
}

export function campaignDetail(tenant: string, id: string) {
  const raw = localStorage.getItem(keyPrefix(tenant) + id);
  if (!raw) throw new Error("Campaign unavailable in this workspace.");
  const c: SavedCampaign = JSON.parse(raw);
  const now = secondsNow();
  const currentMinute = Math.floor(now / 60) * 60;
  const totals = summary(c, now);
  const minutes = Array.from({ length: 60 }, (_, i) => {
    const minute = currentMinute - (59 - i) * 60;
    const before = counts(c, minute - 1);
    const end = counts(c, Math.min(now, minute + 59));
    return {
      minute,
      attempts: end.attempts - before.attempts,
      sent: end.sent - before.sent,
    };
  }).filter((b) => b.attempts > 0);
  const errors: Record<string, number> = {};
  if (totals.timeouts) errors["Provider timeout"] = totals.timeouts;
  if (totals.failed) errors["Retry exhausted"] = totals.failed;
  return { ...totals, minutes, errors };
}

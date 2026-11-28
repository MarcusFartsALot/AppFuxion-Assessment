export type Campaign = {
  id: string;
  name: string;
  template: string;
  sent: number;
  failed: number;
  pending: number;
  status: "RUNNING" | "SCHEDULED";
};
export type Scenario = {
  title: string;
  body: string;
  total: number;
  secondsPerAttempt: number;
  failureRate: number;
  startOffset: number;
};
export function decodeFeed(input: unknown, tenant: string): Scenario[] {
  if (
    !input ||
    typeof input !== "object" ||
    !("tenant" in input) ||
    input.tenant !== tenant ||
    !("scenarios" in input) ||
    !Array.isArray(input.scenarios)
  )
    throw Error("Unexpected workspace feed.");
  return input.scenarios.map((v: unknown) => {
    if (!v || typeof v !== "object") throw Error("Invalid campaign.");
    const r = v as Record<string, unknown>;
    for (const key of ["title", "body"])
      if (typeof r[key] !== "string" || !r[key].trim())
        throw Error("Invalid campaign text.");
    for (const key of [
      "total",
      "secondsPerAttempt",
      "failureRate",
      "startOffset",
    ])
      if (typeof r[key] !== "number" || !Number.isFinite(r[key]))
        throw Error("Invalid campaign metrics.");
    const s = r as Scenario;
    if (
      !Number.isSafeInteger(s.total) ||
      s.total <= 0 ||
      s.secondsPerAttempt <= 0 ||
      s.failureRate < 0 ||
      s.failureRate > 1
    )
      throw Error("Invalid delivery parameters.");
    return s;
  });
}
export function project(
  tenant: string,
  scenarios: Scenario[],
  now: number,
): Campaign[] {
  const hour = Math.floor(now / 3600000),
    elapsed = (now - hour * 3600000) / 1000;
  return scenarios.map((s, i) => {
    const age = elapsed - s.startOffset;
    const attempted = Math.min(
      s.total,
      Math.max(0, Math.floor(age / s.secondsPerAttempt)),
    );
    const failed = Math.floor(attempted * s.failureRate);
    return {
      id: [tenant, hour, i].join("-"),
      name: s.title,
      template: s.body,
      sent: attempted - failed,
      failed,
      pending: s.total - attempted,
      status: age < 0 ? "SCHEDULED" : "RUNNING",
    };
  });
}
export const highFailure = (c: Campaign) =>
  c.failed > (c.failed + c.sent) * 0.2;
export type State = {
  items: Campaign[];
  updated: number;
  loading: boolean;
  pulling: boolean;
  alertsEnabled: boolean;
  error: string;
  preview: Campaign | null;
};
export const initial: State = {
  items: [],
  updated: 0,
  loading: true,
  pulling: false,
  alertsEnabled: false,
  error: "",
  preview: null,
};
export type Event =
  | { type: "permission"; granted: boolean }
  | { type: "pull" }
  | { type: "data"; items: Campaign[]; updated: number }
  | { type: "settled"; error: string }
  | { type: "preview"; campaign: Campaign | null };
export function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "permission":
      return { ...state, alertsEnabled: event.granted };
    case "pull":
      return { ...state, pulling: true };
    case "data":
      return {
        ...state,
        items: event.items,
        updated: event.updated,
        loading: false,
      };
    case "settled":
      return { ...state, pulling: false, loading: false, error: event.error };
    case "preview":
      return { ...state, preview: event.campaign };
  }
}

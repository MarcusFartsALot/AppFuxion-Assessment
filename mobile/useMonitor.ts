import { useCallback, useEffect, useReducer, useRef } from "react";
import { AppState } from "react-native";
import { cached, download } from "./monitorStore";
import {
  reduce,
  initial,
  project,
  type Campaign,
  type Scenario,
} from "./monitorModel";
import { notifyFailures, enableAlerts, alertsAllowed } from "./criticalAlerts";

type Intent =
  | { type: "refresh" }
  | { type: "open"; campaign: Campaign }
  | { type: "close" }
  | { type: "enableAlerts" };
export function useMonitor(tenant: string) {
  const [state, dispatch] = useReducer(reduce, initial);
  const current = useRef<{ scenarios: Scenario[]; updated: number } | null>(
    null,
  );
  const mounted = useRef(false),
    request = useRef<AbortController | null>(null);
  const alertBusy = useRef(false);
  const present = useCallback(
    (notify: boolean) => {
      if (!mounted.current || !current.current) return;
      const { scenarios, updated } = current.current,
        items = project(tenant, scenarios, Date.now());
      dispatch({ type: "data", items, updated });
      if (notify && !alertBusy.current) {
        alertBusy.current = true;
        void notifyFailures(
          items,
          () => mounted.current && AppState.currentState === "active",
        )
          .catch(() => {
            if (mounted.current)
              dispatch({
                type: "settled",
                error: "Could not deliver the device alert.",
              });
          })
          .finally(() => {
            alertBusy.current = false;
          });
      }
    },
    [tenant],
  );
  const sync = useCallback(
    async (manual: boolean) => {
      if (request.current) return;
      const controller = new AbortController();
      request.current = controller;
      const timeout = setTimeout(() => controller.abort(), 8000);
      if (manual) dispatch({ type: "pull" });
      let error = "";
      try {
        const feed = await download(tenant, controller.signal);
        if (!mounted.current || request.current !== controller) return;
        current.current = feed;
        present(true);
      } catch {
        error = current.current
          ? "Feed unavailable. Showing the saved simulation."
          : "Could not load campaigns. Connect to the internet and pull to retry.";
      } finally {
        clearTimeout(timeout);
        if (request.current === controller) {
          request.current = null;
          if (mounted.current) dispatch({ type: "settled", error });
        }
      }
    },
    [tenant, present],
  );
  useEffect(() => {
    mounted.current = true;
    let alive = true;
    void alertsAllowed()
      .then((granted) => {
        if (alive) dispatch({ type: "permission", granted });
      })
      .catch(() => {});
    void (async () => {
      try {
        const saved = await cached(tenant);
        if (saved && alive) {
          current.current = saved;
          present(false);
        }
      } catch {
        /* Refresh can repair a malformed cached feed. */
      }
      if (alive) await sync(false);
    })();
    return () => {
      alive = false;
      mounted.current = false;
      request.current?.abort();
      request.current = null;
    };
  }, [tenant, present, sync]);
  useEffect(() => {
    if (state.preview) return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") present(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [state.preview, present]);
  async function send(intent: Intent) {
    switch (intent.type) {
      case "open":
        dispatch({ type: "preview", campaign: intent.campaign });
        break;
      case "close":
        dispatch({ type: "preview", campaign: null });
        break;
      case "refresh":
        await sync(true);
        break;
      case "enableAlerts":
        try {
          const granted = await enableAlerts();
          if (mounted.current) {
            dispatch({ type: "permission", granted });
            dispatch({
              type: "settled",
              error: granted
                ? ""
                : "Allow notifications in device settings to receive critical alerts.",
            });
            if (granted) present(true);
          }
        } catch {
          if (mounted.current)
            dispatch({
              type: "settled",
              error: "Device notification settings are unavailable.",
            });
        }
    }
  }
  return { state, send };
}

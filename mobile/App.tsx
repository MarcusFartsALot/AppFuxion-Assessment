import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  ActivityIndicator,
} from "react-native";
import * as SQLite from "expo-sqlite";

type Campaign = {
  id: string;
  name: string;
  template: string;
  sent: number;
  failed: number;
  pending: number;
  status: string;
};
const base = (
  process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000"
).replace(/\/$/, "");
const dbPromise = SQLite.openDatabaseAsync("monitor.db").then(async (db) => {
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS snapshot (tenant TEXT PRIMARY KEY, payload TEXT, updated INTEGER)",
  );
  return db;
});
function button(label: string, action: () => void) {
  return (
    <Pressable accessibilityRole="button" onPress={action} style={s.button}>
      <Text style={s.action}>{label}</Text>
    </Pressable>
  );
}
function Monitor({ tenant }: { tenant: string }) {
  const [items, setItems] = useState<Campaign[]>([]),
    [updated, setUpdated] = useState(0),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const [preview, select] = useState<Campaign | null>(null),
    [compact, toggle] = useState(false),
    [narrow, resize] = useState(false);
  const { width } = useWindowDimensions(),
    active = useRef(false),
    inFlight = useRef(false);
  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const campaigns: Campaign[] = [];
      for (const status of ["RUNNING", "SCHEDULED"]) {
        let more = true,
          page = 1;
        while (more) {
          const res = await fetch(
            base + "/campaigns?status=" + status + "&page=" + page++,
            {
              headers: { Authorization: "Bearer " + tenant + "-demo" },
              signal: controller.signal,
            },
          );
          if (!res.ok) throw Error("Service unavailable");
          const body = await res.json();
          if (!Array.isArray(body.items))
            throw Error("Invalid campaign response");
          campaigns.push(...body.items);
          more = body.hasMore;
        }
      }
      const unique = Array.from(
          new Map(campaigns.map((c) => [c.id, c])).values(),
        ),
        stamp = Date.now();
      const db = await dbPromise;
      await db.runAsync(
        "INSERT OR REPLACE INTO snapshot VALUES(?,?,?)",
        tenant,
        JSON.stringify(unique),
        stamp,
      );
      if (active.current) {
        setItems(unique);
        setUpdated(stamp);
        setError("");
      }
    } catch {
      if (active.current) setError("Offline or service unavailable.");
    } finally {
      clearTimeout(timeout);
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  }, [tenant]);
  useEffect(() => {
    active.current = true;
    const load = async () => {
      try {
        const row = await (
          await dbPromise
        ).getFirstAsync<{ payload: string; updated: number }>(
          "SELECT payload,updated FROM snapshot WHERE tenant=?",
          tenant,
        );
        if (row && active.current) {
          setItems(JSON.parse(row.payload));
          setUpdated(row.updated);
        }
      } catch {
        if (active.current) setError("Local cache unavailable.");
      }
      if (active.current) void refresh();
    };
    void load();
    const timer = setInterval(refresh, 5000);
    return () => {
      active.current = false;
      clearInterval(timer);
    };
  }, [refresh, tenant]);
  if (preview)
    return (
      <ScrollView contentContainerStyle={s.page}>
        {button("← Campaign health", () => select(null))}
        <Text style={s.title}>Push preview</Text>
        <View
          style={[s.card, { width: Math.min(width - 40, narrow ? 260 : 420) }]}
        >
          <Text style={s.muted}>DISPATCH · now</Text>
          <Text style={s.name} numberOfLines={compact ? 1 : undefined}>
            {preview.name}
          </Text>
          <Text numberOfLines={compact ? 1 : undefined}>
            {preview.template}
          </Text>
        </View>
        {button(compact ? "Expand notification" : "Collapse notification", () =>
          toggle(!compact),
        )}
        {button(narrow ? "Use device width" : "Preview narrow width", () =>
          resize(!narrow),
        )}
      </ScrollView>
    );
  return (
    <ScrollView
      contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}
    >
      <Text style={s.title}>Campaign health</Text>
      <Text>
        {updated
          ? "Updated " + new Date(updated).toLocaleString()
          : "Waiting for first sync"}
      </Text>
      {error && (
        <Text accessibilityRole="alert">
          {error}{" "}
          {updated ? "Showing saved campaigns." : "No saved snapshot yet."}
        </Text>
      )}
      {busy && !updated && <ActivityIndicator />}
      {!busy && !error && !items.length && (
        <Text>No active campaigns in this workspace.</Text>
      )}
      {items.map((c) => {
        const high = c.failed / Math.max(1, c.sent + c.failed) > 0.2;
        return (
          <View key={c.id} style={s.card}>
            <Text
              style={{ color: high ? "#9c332a" : "#156342", fontWeight: "700" }}
            >
              {high ? "HIGH_FAILURE" : "HEALTHY"} · {c.status}
            </Text>
            <Text style={s.name}>{c.name}</Text>
            <Text>
              Sent {c.sent} Failed {c.failed} Pending {c.pending}
            </Text>
            {button("Preview notification", () => select(c))}
          </View>
        );
      })}
    </ScrollView>
  );
}
export default function App() {
  const [tenant, switchTo] = useState("atlas");
  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Text style={s.brand}>Dispatch</Text>
        {button("Workspace · " + tenant, () =>
          switchTo(tenant === "atlas" ? "orbit" : "atlas"),
        )}
      </View>
      <Monitor key={tenant} tenant={tenant} />
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f3f7f3", paddingTop: 24 },
  header: {
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { fontSize: 24, fontWeight: "800", color: "#164c39" },
  page: { padding: 20, gap: 14, flexGrow: 1 },
  title: { fontSize: 32, fontWeight: "700" },
  card: {
    backgroundColor: "white",
    padding: 18,
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d6e2d9",
  },
  name: { fontSize: 20, fontWeight: "600" },
  muted: { color: "#576c60" },
  button: {
    alignSelf: "flex-start",
    padding: 10,
    backgroundColor: "#e1eee5",
    borderRadius: 7,
  },
  action: { color: "#144d36", fontWeight: "600" },
});

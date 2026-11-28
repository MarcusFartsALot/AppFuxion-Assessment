import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  ScrollView,
  View,
  Text,
  Pressable,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  ActivityIndicator,
  AppState,
  Modal,
  AccessibilityInfo,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SQLite from "expo-sqlite";

import { readDemoFeed, type Campaign } from "./demoFeed";
const dbPromise = SQLite.openDatabaseAsync("dispatch-frontend.db").then(
  async (db) => {
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS snapshot (tenant TEXT PRIMARY KEY, payload TEXT, updated INTEGER)",
    );
    return db;
  },
);
function button(label: string, action: () => void) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={action}
      style={({ pressed }) => [s.button, pressed && { opacity: 0.7 }]}
    >
      <Text style={s.action}>{label}</Text>
    </Pressable>
  );
}
function PushPreview({
  preview,
  close,
  reduceMotion,
}: {
  preview: Campaign;
  close: () => void;
  reduceMotion: boolean;
}) {
  const [compact, toggle] = useState(false),
    [narrow, resize] = useState(false);
  const { width } = useWindowDimensions();
  return (
    <Modal
      presentationStyle="pageSheet"
      animationType={reduceMotion ? "none" : "slide"}
      onRequestClose={close}
    >
      <SafeAreaView style={s.safe}>
        <ScrollView contentContainerStyle={s.page}>
          {button("← Campaign health", close)}
          <Text style={s.title}>Push preview</Text>
          <View
            style={[
              s.card,
              {
                width: Math.min(width - 40, narrow ? 300 : 560),
                maxWidth: "100%",
              },
            ]}
          >
            <Text style={s.muted}>DISPATCH · now</Text>
            <Text style={s.name} numberOfLines={compact ? 1 : undefined}>
              {preview.name}
            </Text>
            <Text numberOfLines={compact ? 1 : undefined}>
              {preview.template}
            </Text>
          </View>
          {button(
            compact ? "Expand notification" : "Collapse notification",
            () => toggle(!compact),
          )}
          {button(narrow ? "Use device width" : "Preview phone width", () =>
            resize(!narrow),
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Monitor({ tenant }: { tenant: string }) {
  const [items, setItems] = useState<Campaign[]>([]),
    [updated, setUpdated] = useState(0),
    [loading, setLoading] = useState(true),
    [pulling, setPulling] = useState(false),
    [error, setError] = useState("");
  const [preview, select] = useState<Campaign | null>(null);
  const active = useRef(false),
    inFlight = useRef(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduceMotion(value);
    });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  const refresh = useCallback(
    async (manual = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (manual) setPulling(true);
      try {
        const stamp = Date.now();
        const campaigns = readDemoFeed(tenant, stamp);
        const db = await dbPromise;
        await db.runAsync(
          "INSERT OR REPLACE INTO snapshot VALUES(?,?,?)",
          tenant,
          JSON.stringify(campaigns),
          stamp,
        );
        if (active.current) {
          setItems(campaigns);
          setUpdated(stamp);
          setError("");
        }
      } catch {
        if (active.current)
          setError("Could not update the local campaign cache.");
      } finally {
        inFlight.current = false;
        if (active.current) {
          setPulling(false);
          setLoading(false);
        }
      }
    },
    [tenant],
  );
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

    return () => {
      active.current = false;
    };
  }, [refresh, tenant]);
  useEffect(() => {
    if (preview) return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [preview, refresh]);
  return (
    <ScrollView
      contentContainerStyle={s.page}
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => void refresh(true)}
        />
      }
    >
      {preview && (
        <PushPreview
          preview={preview}
          close={() => select(null)}
          reduceMotion={reduceMotion}
        />
      )}
      <Text style={s.title}>Campaign health</Text>
      <Text style={s.muted}>
        Simulated deliveries · Refreshes every 5 seconds
      </Text>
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
      {loading && !updated && <ActivityIndicator />}
      {!loading && !error && !items.length && (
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
            <View style={s.metrics}>
              {Object.entries({
                Sent: c.sent,
                Failed: c.failed,
                Pending: c.pending,
              }).map(([label, value]) => (
                <View key={label} style={s.metric}>
                  <Text style={s.muted}>{label}</Text>
                  <Text style={s.number}>{value.toLocaleString()}</Text>
                </View>
              ))}
            </View>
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
    <SafeAreaProvider>
      <SafeAreaView style={s.safe}>
        <View style={s.header}>
          <Text style={s.brand}>Dispatch</Text>
          <View style={s.tabs} accessibilityLabel="Workspace">
            {["atlas", "orbit"].map((id) => (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: id === tenant }}
                accessibilityLabel={id + " workspace"}
                style={[s.tab, id === tenant && s.selected]}
                onPress={() => switchTo(id)}
              >
                <Text
                  style={{
                    color: id === tenant ? "#123a30" : "white",
                    fontWeight: "600",
                  }}
                >
                  {id === "atlas" ? "Atlas" : "Orbit"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Monitor key={tenant} tenant={tenant} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f3f7f3" },
  header: {
    backgroundColor: "#123a30",
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { fontSize: 24, fontWeight: "800", color: "white" },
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
  tabs: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#699080",
    borderRadius: 9,
    padding: 2,
  },
  tab: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 6,
  },
  selected: { backgroundColor: "#edf4ee" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  metric: { flexGrow: 1, minWidth: 60 },
  number: {
    fontSize: 22,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    color: "#18342d",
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

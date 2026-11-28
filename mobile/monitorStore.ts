import * as SQLite from "expo-sqlite";
import { decodeFeed } from "./monitorModel";
const base =
  "https://raw.githubusercontent.com/MarcusFartsALot/AppFuxion-Assessment/main/mobile/feeds";
let opening: Promise<SQLite.SQLiteDatabase> | undefined;
export function database() {
  return (opening ??= SQLite.openDatabaseAsync("dispatch-frontend.db")
    .then(async (db) => {
      await db.execAsync(
        "CREATE TABLE IF NOT EXISTS feed(tenant TEXT PRIMARY KEY,payload TEXT NOT NULL,updated INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS notified(id TEXT PRIMARY KEY,at INTEGER NOT NULL)",
      );
      return db;
    })
    .catch((err) => {
      opening = undefined;
      throw err;
    }));
}
export async function cached(tenant: string) {
  const db = await database();
  const row = await db.getFirstAsync<{ payload: string; updated: number }>(
    "SELECT payload,updated FROM feed WHERE tenant=?",
    tenant,
  );
  return (
    row && {
      scenarios: decodeFeed(JSON.parse(row.payload), tenant),
      updated: row.updated,
    }
  );
}
export async function download(tenant: string, signal: AbortSignal) {
  const response = await fetch(
    base + "/" + encodeURIComponent(tenant) + ".json",
    { signal, headers: { Accept: "application/json" } },
  );
  if (!response.ok) throw Error("Workspace feed unavailable.");
  const payload: unknown = await response.json();
  const scenarios = decodeFeed(payload, tenant);
  const updated = Date.now();
  const db = await database();
  await db.runAsync(
    "INSERT OR REPLACE INTO feed VALUES(?,?,?)",
    tenant,
    JSON.stringify({ tenant, scenarios }),
    updated,
  );
  return { scenarios, updated };
}

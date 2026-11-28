import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { database } from "./monitorStore";
import { highFailure, type Campaign } from "./monitorModel";
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
const channel = "campaign-health";
export async function alertsAllowed() {
  return (await Notifications.getPermissionsAsync()).granted;
}
export async function enableAlerts() {
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync(channel, {
      name: "Campaign health",
      importance: Notifications.AndroidImportance.HIGH,
    });
  const permission = await Notifications.requestPermissionsAsync();
  return permission.granted;
}
export async function notifyFailures(items: Campaign[], active: () => boolean) {
  const failures = items.filter(highFailure);
  if (!failures.length || !(await Notifications.getPermissionsAsync()).granted)
    return;
  const db = await database();
  for (const c of failures) {
    if (!active()) return;
    const claim = await db.runAsync(
      "INSERT OR IGNORE INTO notified VALUES(?,?)",
      c.id,
      Date.now(),
    );
    if (!claim.changes) continue;
    try {
      if (!active()) {
        await db.runAsync("DELETE FROM notified WHERE id=?", c.id);
        return;
      }
      await Notifications.scheduleNotificationAsync({
        identifier: c.id,
        content: {
          title: "Campaign health alert",
          body: "A monitored campaign exceeded 20% failed deliveries. Unlock Dispatch to review.",
        },
        trigger: Platform.OS === "android" ? { channelId: channel } : null,
      });
    } catch (e) {
      await db.runAsync("DELETE FROM notified WHERE id=?", c.id);
      throw e;
    }
  }
}

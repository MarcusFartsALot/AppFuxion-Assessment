import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import * as Auth from "expo-local-authentication";
import Constants from "expo-constants";
export default function BiometricGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false),
    [message, report] = useState(
      "Verify your identity to open the campaign monitor.",
    ),
    [busy, setBusy] = useState(false);
  const pending = useRef(false),
    generation = useRef(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        generation.current++;
        setOpen(false);
      } else if (state === "inactive" && !pending.current) setOpen(false);
    });
    return () => {
      generation.current++;
      sub.remove();
    };
  }, []);
  async function unlock() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const token = generation.current;
    try {
      const methods = await Auth.supportedAuthenticationTypesAsync();
      if (!methods.length || !(await Auth.isEnrolledAsync())) {
        report(
          "Set up Face ID, Touch ID or fingerprint recognition in device settings, then try again.",
        );
        return;
      }
      if (
        Platform.OS === "ios" &&
        Constants.executionEnvironment === "storeClient" &&
        methods.includes(Auth.AuthenticationType.FACIAL_RECOGNITION) &&
        !methods.includes(Auth.AuthenticationType.FINGERPRINT)
      ) {
        report(
          "Face ID needs a development build on this device. A Touch ID iPad can use Expo Go.",
        );
        return;
      }
      const result = await Auth.authenticateAsync({
        promptMessage: "Unlock Dispatch",
        disableDeviceFallback: true,
        fallbackLabel: "",
        biometricsSecurityLevel: "strong",
      });
      if (token === generation.current && result.success) setOpen(true);
      else report("Dispatch is locked. Try again when you are ready.");
    } catch {
      report(
        "Biometric authentication is unavailable. Check the device settings and try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (open) return <>{children}</>;
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 28, gap: 18 }}>
      <Text style={{ fontSize: 30, fontWeight: "700", color: "#123a30" }}>
        Dispatch is locked
      </Text>
      <Text accessibilityLiveRegion="polite">{message}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={unlock}
        style={{ backgroundColor: "#146248", borderRadius: 9, padding: 15 }}
      >
        <Text
          style={{ color: "white", textAlign: "center", fontWeight: "600" }}
        >
          {busy ? "Verifying…" : "Unlock with biometrics"}
        </Text>
      </Pressable>
    </View>
  );
}

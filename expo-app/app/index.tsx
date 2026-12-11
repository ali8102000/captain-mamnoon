import { useEffect, useState } from "react";
import { Redirect, type Href } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { Platform, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image as ExpoImage } from "expo-image";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-preference";
import { APP_VARIANT } from "@/lib/app-variant";

export default function Index() {
  const { loading, session, roles } = useAuth();
  const { language } = useLanguage();
  const [nextRoute, setNextRoute] = useState<Href | null>(null);

  useEffect(() => {
    if (loading || nextRoute) return;
    let active = true;
    async function readLocal(key: string) {
      if (Platform.OS === "web" && typeof localStorage !== "undefined") return localStorage.getItem(key);
      return SecureStore.getItemAsync(key);
    }
    void (async () => {
      try {
        const [savedGovernorate, onboardingDone] = await Promise.all([
          readLocal("mamnoon_governorate"),
          readLocal("mamnoon.onboarding.v1"),
        ]);
        if (!active) return;

        if (!session && onboardingDone !== "done") {
          setNextRoute("/onboarding");
        } else if (!savedGovernorate) {
          setNextRoute("/select-governorate");
        } else if (!session) {
          setNextRoute("/auth");
        } else if (roles.includes("super_admin")) {
          setNextRoute("/admin/bootstrap");
        } else if (APP_VARIANT === "worker" && !roles.includes("worker")) {
          setNextRoute("/onboarding/worker");
        } else if (APP_VARIANT === "driver" && !roles.includes("driver")) {
          setNextRoute({ pathname: "/onboarding/driver", params: { providerType: "driver" } });
        } else if (APP_VARIANT === "large_driver" && !roles.includes("large_driver")) {
          setNextRoute({ pathname: "/onboarding/driver", params: { providerType: "large_driver" } });
        } else {
          setNextRoute("/home");
        }
      } catch (error) {
        console.warn("[startup] Local startup preferences unavailable:", error);
        if (active) setNextRoute("/select-governorate");
      }
    })();
    return () => { active = false; };
  }, [loading, nextRoute, session?.user.id, roles]);

  if (nextRoute) return <Redirect href={nextRoute} />;

  return (
    <View style={styles.page}>
      <StatusBar hidden />
      <ExpoImage
        source={require("../assets/brand/mamnoon-splash.webp")}
        style={styles.splashArtwork}
        contentFit="cover"
        accessibilityLabel="الهوية البصرية الرسمية لممنون"
        transition={180}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#EAF5FF" },
  splashArtwork: { width: "100%", height: "100%" },
});

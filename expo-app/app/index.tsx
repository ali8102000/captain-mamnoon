import { useEffect, useState } from "react";
import { Redirect, type Href } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { Platform, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image as ExpoImage } from "expo-image";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-preference";
import { APP_VARIANT } from "@/lib/app-variant";

function BaghdadScene() {
  return <View style={styles.scene}>
    <Svg width="100%" height="100%" viewBox="0 0 360 112" preserveAspectRatio="xMidYMid meet">
      <Path d="M0 71 L18 71 L18 43 L28 43 L28 71 L42 71 L42 31 L49 31 L49 71 L66 71 L66 49 L76 49 L76 71 L92 71 L92 24 L99 24 L99 71 L116 71 L116 42 L126 42 L126 71 L145 71 L145 53 L155 53 L155 71 L174 71 L174 37 L182 37 L182 71 L201 71 L201 47 L210 47 L210 71 L230 71 L230 32 L238 32 L238 71 L256 71 L256 48 L266 48 L266 71 L284 71 L284 39 L292 39 L292 71 L314 71 L314 52 L324 52 L324 71 L360 71 L360 112 L0 112 Z" fill="#DCEFFF"/>
      <Path d="M0 78 Q65 69 128 78 T256 78 T360 78 L360 112 L0 112 Z" fill="#B8DDF7"/>
      <Path d="M0 91 Q70 82 140 91 T280 91 T360 91" fill="none" stroke="#1687D4" strokeWidth="2" opacity="0.65"/>
      <Path d="M0 73 Q45 58 90 73 M270 73 Q315 58 360 73" fill="none" stroke="#1687D4" strokeWidth="3" strokeLinecap="round"/>
      <Path d="M88 73 Q180 20 272 73" fill="none" stroke="#1687D4" strokeWidth="4" strokeLinecap="round"/>
      <Path d="M172 38 L172 18 L180 8 L188 18 L188 38 M176 18 L184 18 M180 8 L180 3" fill="none" stroke="#1687D4" strokeWidth="2.5" strokeLinecap="round"/>
      <Path d="M0 104 Q90 96 180 104 T360 104" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.8"/>
    </Svg>
  </View>;
}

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

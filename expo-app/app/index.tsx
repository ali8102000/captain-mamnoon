import { Redirect, type Href } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { useAuth } from "@/lib/auth-context";
import mamnoonLogo from "../assets/mamnoon-logo.png";
import startupImage from "../assets/brand/mamnoon-splash.jpg";
import { AnimatedMamnoonSplash } from "@/components/animated-mamnoon-splash";
import { BRAND_ROLE_LABEL } from "@/lib/brand-identity";
import { useCompanyBranding } from "@/lib/company-branding";
import { APP_VARIANT } from "@/lib/app-variant";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, ActivityIndicator, Image, ImageBackground, Text, StyleSheet, Animated, Easing } from "react-native";
import { StatusBar } from "expo-status-bar";

const STAFF_ROLES = ["admin", "super_admin", "support", "finance", "moderator"];

export default function Index() {
  const { loading, session, roles } = useAuth();
  const { companyName, logoUrl, welcomeMessage, welcomeVisualAnimated, splashScreenUrl, isLoaded: brandingLoaded } = useCompanyBranding();
  const [splashFinished, setSplashFinished] = useState(false);
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState<boolean | null>(null);
  const shouldAnimateBranding = welcomeVisualAnimated && reduceMotionEnabled === false;
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotionEnabled(enabled);
    }).catch(() => {
      // Prefer a static startup visual if the device accessibility setting cannot be read.
      if (active) setReduceMotionEnabled(true);
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotionEnabled);
    return () => { active = false; subscription.remove(); };
  }, []);
  const logoScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!shouldAnimateBranding) { logoScale.stopAnimation(); logoScale.setValue(1); return; }
    const logoLoop = Animated.loop(Animated.sequence([
      Animated.timing(logoScale, { toValue: 1.045, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(logoScale, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    logoLoop.start();
    return () => logoLoop.stop();
  }, [shouldAnimateBranding, logoScale]);
  const [nextRoute, setNextRoute] = useState<Href | null>(null);
  const STARTUP_MIN_DURATION_MS = 2300;

  // Do not add an artificial splash delay; route as soon as auth is ready.
  useEffect(() => {
    if (loading || !brandingLoaded) return;
    const timer = setTimeout(() => setSplashFinished(true), Math.max(STARTUP_MIN_DURATION_MS, splashScreenUrl ? 2200 : 0));
    return () => clearTimeout(timer);
  }, [loading, brandingLoaded, splashScreenUrl]);

  useEffect(() => {
    if (loading || !brandingLoaded || !splashFinished || nextRoute) return;
    let active = true;
    void (async () => {
      try {
        const saved = Platform.OS === "web" && typeof localStorage !== "undefined"
          ? localStorage.getItem("mamnoon_governorate")
          : await Promise.race([
              SecureStore.getItemAsync("mamnoon_governorate"),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ]);
        if (active) {
          if (!saved) {
            setNextRoute("/select-governorate");
          } else if (!session) {
            setNextRoute("/auth");
          } else if (APP_VARIANT === "customer" && roles.includes("super_admin")) {
            setNextRoute("/admin/bootstrap");
          } else if (APP_VARIANT !== "customer" && roles.some((role) => STAFF_ROLES.includes(role))) {
            // Staff accounts are exempt from provider onboarding, matching home.tsx and ProviderApprovalGate.
            setNextRoute("/home");
          } else if (APP_VARIANT === "worker" && !roles.includes("worker")) {
            setNextRoute("/onboarding/worker");
          } else if (APP_VARIANT === "driver" && !roles.includes("driver")) {
            setNextRoute({ pathname: "/onboarding/driver", params: { providerType: "driver" } });
          } else if (APP_VARIANT === "large_driver" && !roles.includes("large_driver")) {
            setNextRoute({ pathname: "/onboarding/driver", params: { providerType: "large_driver" } });
          } else {
            setNextRoute("/home");
          }
        }
      } catch (error) {
        console.warn("[startup] Saved governorate unavailable; opening safe selection:", error);
        if (active) setNextRoute("/select-governorate");
      }
    })();
    return () => { active = false; };
  }, [loading, brandingLoaded, splashFinished, nextRoute, session?.user.id, roles]);

  if (loading || !brandingLoaded || !splashFinished || !nextRoute) {
    return <View style={styles.splash}><StatusBar hidden /><AnimatedMamnoonSplash logoSource={mamnoonLogo} /></View>;
  }

  return <Redirect href={nextRoute} />;
}

const styles = StyleSheet.create({
  splash: { flex: 1, width: "100%", height: "100%", backgroundColor: "#0900FF" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "transparent", padding: 24 },
  logo: { width: 164, height: 164, marginBottom: 14, borderRadius: 24, backgroundColor: "#FFFFFF" },
  brand: { color: "#17324D", fontSize: 27, fontWeight: "900", letterSpacing: 0.1, textAlign: "center", width: "100%", maxWidth: 340, lineHeight: 38, flexShrink: 1 },
  tagline: { color: "#526477", fontSize: 15, fontWeight: "700", marginTop: 12, width: "100%", maxWidth: 340, textAlign: "center", lineHeight: 27, flexWrap: "wrap", includeFontPadding: false },
  loader: { marginTop: 26 },
  splashBadge: { position: "absolute", bottom: 72, alignSelf: "center", borderWidth: 2, borderColor: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8 },
  splashBadgeText: { color: "#0800FF", fontSize: 18, fontWeight: "900" },
  brandBadge: { borderWidth: 2, borderColor: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8, marginBottom: 10 },
  brandBadgeText: { color: "#0800FF", fontSize: 18, fontWeight: "900" },
  loaderSpace: { height: 42 },
});

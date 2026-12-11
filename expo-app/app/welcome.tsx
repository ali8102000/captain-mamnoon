import { useEffect } from "react";
import { Text, View } from "react-native";
import { Stack, router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { Image as ExpoImage } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "@/lib/auth-context";

export default function WelcomeScreen() {
  const { session, loading, roles } = useAuth();

  useEffect(() => {
    let active = true;
    async function continueToApp() {
      if (loading) return;
      if (session) {
        if (roles.includes("super_admin")) router.replace("/admin/bootstrap");
        else router.replace("/home");
        return;
      }
      try {
        const completed = await SecureStore.getItemAsync("mamnoon.onboarding.v1");
        if (!active) return;
        if (completed === "done") router.replace("/auth");
        else router.replace("/onboarding");
      } catch {
        if (active) router.replace("/auth");
      }
    }
    void continueToApp();
    return () => { active = false; };
  }, [loading, session?.user.id, roles]);

  return (
    <View style={{ flex: 1, backgroundColor: "#EAF5FF" }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar hidden />
      <ExpoImage
        source={require("../assets/brand/mamnoon-splash.webp")}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        accessibilityLabel="الهوية البصرية الرسمية لممنون"
      />
      <Text accessibilityLabel="أهلاً بك في ممنون" style={{ position: "absolute", opacity: 0 }}>أهلاً بك في ممنون</Text>
    </View>
  );
}

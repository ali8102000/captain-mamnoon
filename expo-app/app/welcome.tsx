import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Image } from "react-native";
import { router, Stack } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { palette } from "@/styles/theme";
import { Image as ExpoImage } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { useCompanyBranding } from "@/lib/company-branding";
import { useLanguage } from "@/lib/language-preference";
import * as SecureStore from "expo-secure-store";

function BaghdadWelcomeScene() {
  return <View style={styles.cityScene}>
    <Svg width="100%" height="100%" viewBox="0 0 360 112" preserveAspectRatio="xMidYMid meet">
      <Path d="M0 71 L18 71 L18 43 L28 43 L28 71 L42 71 L42 31 L49 31 L49 71 L66 71 L66 49 L76 49 L76 71 L92 71 L92 24 L99 24 L99 71 L116 71 L116 42 L126 42 L126 71 L145 71 L145 53 L155 53 L155 71 L174 71 L174 37 L182 37 L182 71 L201 71 L201 47 L210 47 L210 71 L230 71 L230 32 L238 32 L238 71 L256 71 L256 48 L266 48 L266 71 L284 71 L284 39 L292 39 L292 71 L314 71 L314 52 L324 52 L324 71 L360 71 L360 112 L0 112 Z" fill="#DCECE2"/>
      <Path d="M0 78 Q65 69 128 78 T256 78 T360 78 L360 112 L0 112 Z" fill="#B9DCC8"/>
      <Path d="M0 91 Q70 82 140 91 T280 91 T360 91" fill="none" stroke="#0B6B3A" strokeWidth="2" opacity="0.65"/>
      <Path d="M0 73 Q45 58 90 73 M270 73 Q315 58 360 73" fill="none" stroke="#0B6B3A" strokeWidth="3" strokeLinecap="round"/>
      <Path d="M88 73 Q180 20 272 73" fill="none" stroke="#0B6B3A" strokeWidth="4" strokeLinecap="round"/>
      <Path d="M172 38 L172 18 L180 8 L188 18 L188 38 M176 18 L184 18 M180 8 L180 3" fill="none" stroke="#0B6B3A" strokeWidth="2.5" strokeLinecap="round"/>
      <Path d="M0 104 Q90 96 180 104 T360 104" fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.8"/>
    </Svg>
  </View>;
}

export default function WelcomeScreen() {
  const { session, loading, roles } = useAuth();
  const { language } = useLanguage();
  const { companyName, logoUrl, splashScreenUrl, welcomeMessage, welcomeVisualUrl, welcomeVisualAnimated, isLoaded: brandingLoaded } = useCompanyBranding();

  useEffect(() => {
    let active = true;
    async function continueToApp() {
      if (loading || !brandingLoaded) return;
      if (session) {
        if (roles.includes("super_admin")) router.replace("/admin/bootstrap");
        else router.replace("/home");
        return;
      }
      try {
        const completed = await SecureStore.getItemAsync("mamnoon.onboarding.v1");
        if (active) router.replace(completed === "done" ? "/auth" : "/onboarding");
      } catch {
        if (active) router.replace("/auth");
      }
    }
    void continueToApp();
    return () => { active = false; };
  }, [loading, brandingLoaded, session?.user.id, roles]);

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      {(splashScreenUrl || logoUrl) ? <Image source={{ uri: splashScreenUrl || logoUrl || "" }} style={styles.logo} resizeMode="contain" /> : <View style={styles.mark}><View style={styles.speedLines}><View style={styles.speedLineLong}/><View style={styles.speedLineShort}/><View style={styles.speedLineTiny}/></View><View style={styles.pinShape}><Text style={styles.markText}>M</Text></View></View>}
      <Text style={styles.brand}>{companyName}</Text><Text style={styles.brandEnglish}>Mamnoon</Text>
      <Text style={styles.title} accessibilityLabel="أهلاً بك في ممنون">{language === "en" ? "Welcome to Mamnoon" : language === "ku" ? "بەخێربێیت بۆ مەمنوون" : "مرحباً بك في ممنون"}</Text>
      <Text style={styles.tagline}>{language === "en" ? "All your services .. in one place" : language === "ku" ? "هەموو خزمەتگوزارییەکانت .. لە یەک شوێن" : "كل خدماتك .. في مكان واحد"}</Text>
      {welcomeVisualUrl ? <ExpoImage source={{uri:welcomeVisualUrl}} style={styles.welcomeVisual} contentFit="cover" autoplay={welcomeVisualAnimated}/> : <BaghdadWelcomeScene/>}
      <Text style={styles.desc}>{welcomeMessage}</Text>
      <ActivityIndicator size="small" color={palette.brand} style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.canvasSolid, alignItems: "center", justifyContent: "center", padding: 24 },
  logo: { width: 104, height: 104, borderRadius: 24, backgroundColor: "#FFFFFF", marginBottom: 6 },
  mark: { width: 116, height: 92, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  speedLines: { width: 26, alignItems: "flex-end", gap: 5 },
  speedLineLong: { width: 25, height: 4, borderRadius: 4, backgroundColor: palette.brand },
  speedLineShort: { width: 18, height: 4, borderRadius: 4, backgroundColor: palette.brandGlow },
  speedLineTiny: { width: 11, height: 4, borderRadius: 4, backgroundColor: palette.brandGlow },
  pinShape: { width: 64, height: 64, borderRadius: 32, borderBottomLeftRadius: 8, transform: [{ rotate: "45deg" }], backgroundColor: palette.brand, alignItems: "center", justifyContent: "center", shadowColor: palette.brand, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  markText: { color: "#FFFFFF", fontSize: 29, fontWeight: "900", includeFontPadding: false, transform: [{ rotate: "-45deg" }] },
  brand: { color: palette.ink, fontSize: 30, fontWeight: "900", marginTop: 12 },
  brandEnglish: { color: palette.brand, fontSize: 13, fontWeight: "900", letterSpacing: 2, marginTop: 1 },
  title: { color: palette.brand, fontSize: 25, fontWeight: "900", marginTop: 18, textAlign: "center" },
  tagline: { color: palette.muted, fontSize: 14, fontWeight: "800", marginTop: 8, textAlign: "center" },
  welcomeVisual: { width: "100%", maxWidth: 340, height: 150, borderRadius: 22, marginTop: 14, backgroundColor: "#EAF3ED" },
  cityScene: { width: "100%", maxWidth: 340, height: 105, marginTop: 15, overflow: "hidden", borderRadius: 18, backgroundColor: "#F0F7F2" },
  desc: { color: palette.muted, fontSize: 15, fontWeight: "700", marginTop: 10, width: "100%", maxWidth: 340, textAlign: "center", lineHeight: 27, flexWrap: "wrap" },
  loader: { marginTop: 28 },
});

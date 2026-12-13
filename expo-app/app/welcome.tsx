import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, Image } from "react-native";
import { router, Stack } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { palette } from "@/styles/theme";
import { Image as ExpoImage } from "expo-image";
import { useCompanyBranding } from "@/lib/company-branding";
import { useLanguage } from "@/lib/language-preference";
import brandImage from "../assets/brand/mamnoon-brand.jpg";
import { BRAND_ROLE_LABEL } from "@/lib/brand-identity";

export default function WelcomeScreen() {
  const { language } = useLanguage();
  const { session, loading, roles } = useAuth();
  const { companyName, logoUrl, splashScreenUrl, welcomeMessage, welcomeVisualUrl, welcomeVisualAnimated, isLoaded: brandingLoaded } = useCompanyBranding();

  useEffect(() => {
    if (loading || !brandingLoaded) return;
    if (session) {
      if (roles.includes("super_admin")) router.replace("/admin/bootstrap");
      else router.replace("/home");
    } else {
      router.replace("/auth");
    }
  }, [loading, brandingLoaded, session?.user.id, roles]);

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <Image source={brandImage} style={styles.logo} resizeMode="cover" />
      <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{BRAND_ROLE_LABEL}</Text></View>
      <Text style={styles.brand}>{companyName}</Text>
      <Text style={styles.title}>{language === "en" ? "Welcome to Mamnoon" : language === "ku" ? "بەخێربێیت بۆ ممنون" : "أهلاً بك في ممنون"}</Text>
      <ExpoImage source={brandImage} style={styles.welcomeVisual} contentFit="cover" autoplay={welcomeVisualAnimated}/>
      <Text style={styles.desc}>{welcomeMessage}</Text>
      <ActivityIndicator size="small" color={palette.gold} style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "transparent", alignItems: "center", justifyContent: "center", padding: 24 },
  logo: { width: 104, height: 104, borderRadius: 24, backgroundColor: "#FFFFFF", marginBottom: 6 },
  mark: { width: 88, height: 88, borderRadius: 28, backgroundColor: palette.brand, alignItems: "center", justifyContent: "center", shadowColor: palette.brand, shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  markText: { color: "#FFFFFF", fontSize: 48, fontWeight: "900", includeFontPadding: false },
  brand: { color: palette.ink, fontSize: 32, fontWeight: "900", marginTop: 14 },
  title: { color: palette.brand, fontSize: 25, fontWeight: "900", marginTop: 18, textAlign: "center" },
  welcomeVisual: { width: "100%", maxWidth: 340, height: 150, borderRadius: 22, marginTop: 14, backgroundColor: "#050B13" },
  desc: { color: palette.muted, fontSize: 15, fontWeight: "700", marginTop: 10, width: "100%", maxWidth: 340, textAlign: "center", lineHeight: 27, flexWrap: "wrap" },
  loader: { marginTop: 28 },
  roleBadge: { borderWidth: 2, borderColor: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.95)", borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8, marginTop: 8 },
  roleBadgeText: { color: palette.brand, fontSize: 18, fontWeight: "900" },
});

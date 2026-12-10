import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import Constants from "expo-constants";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLanguage } from "@/lib/language-preference";
import { APP_VARIANT } from "@/lib/app-variant";
import { palette, radius, space } from "@/styles/theme";

export default function AboutMamnoonScreen() {
  const { language } = useLanguage();
  const en = language === "en";
  const ku = language === "ku";
  const title = en ? "About Mamnoon" : ku ? "دەربارەی مەمنوون" : "حول ممنون";
  const description = en
    ? "Mamnoon brings everyday mobility, transport, home services and local experiences together in one trusted place."
    : ku
      ? "مەمنوون گواستنەوە، خزمەتگوزاری ماڵ و خزمەتگوزارییە ڕۆژانەکان لە یەک شوێنی متمانەپێکراودا کۆدەکاتەوە."
      : "ممنون يجمع التنقل والنقل وخدمات المنزل والخدمات اليومية في مكان واحد، بتجربة واضحة وآمنة.";
  const roleLabel = APP_VARIANT === "customer"
    ? (en ? "Customer app" : ku ? "ئەپی کڕیار" : "تطبيق الزبون")
    : APP_VARIANT === "driver" || APP_VARIANT === "captain"
      ? (en ? "Captain app" : ku ? "ئەپی شۆفێر" : "تطبيق الكابتن")
      : APP_VARIANT === "worker" || APP_VARIANT === "usta"
        ? (en ? "Usta app" : ku ? "ئەپی ئەوستا" : "تطبيق الأسطة")
        : (en ? "Naqil app" : ku ? "ئەپی گواستنەوە" : "تطبيق الناقل");
  const version = Constants.expoConfig?.version ?? "1.0.0";
  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandCard}>
          <View style={styles.pin}><Text style={styles.m}>M</Text></View>
          <Text style={styles.brand}>ممنون</Text>
          <Text style={styles.english}>Mamnoon</Text>
          <Text style={styles.role}>{roleLabel}</Text>
        </View>
        <Text style={styles.description}>{description}</Text>
        <View style={styles.infoCard}>
          <Text style={styles.infoLabel}>{en ? "App version" : ku ? "وەشانی ئەپ" : "إصدار التطبيق"}</Text>
          <Text style={styles.infoValue}>{version}</Text>
        </View>
        <Pressable onPress={() => router.push("/privacy")} style={styles.link}><Text style={styles.linkText}>{en ? "Privacy policy" : ku ? "سیاسەتی تایبەتمەندی" : "سياسة الخصوصية"}</Text><Text style={styles.arrow}>‹</Text></Pressable>
        <Pressable onPress={() => router.push("/terms")} style={styles.link}><Text style={styles.linkText}>{en ? "Terms and conditions" : ku ? "مەرج و ڕێساکان" : "الشروط والأحكام"}</Text><Text style={styles.arrow}>‹</Text></Pressable>
        <Text style={styles.footer}>© {new Date().getFullYear()} Mamnoon</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvasSolid },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: 10 },
  back: { width: 40, height: 40, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center" },
  backText: { color: palette.brand, fontSize: 30, lineHeight: 32 },
  headerTitle: { color: palette.ink, fontSize: 20, fontWeight: "900" },
  content: { padding: space.xl, gap: 14 },
  brandCard: { alignItems: "center", paddingVertical: 28, borderRadius: radius.xl, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  pin: { width: 66, height: 66, borderRadius: 33, borderBottomLeftRadius: 9, backgroundColor: palette.brand, alignItems: "center", justifyContent: "center", transform: [{ rotate: "45deg" }] },
  m: { color: "#FFFFFF", fontSize: 28, fontWeight: "900", transform: [{ rotate: "-45deg" }] },
  brand: { color: palette.ink, fontSize: 28, fontWeight: "900", marginTop: 14 },
  english: { color: palette.brand, fontSize: 13, fontWeight: "900", letterSpacing: 2 },
  role: { color: palette.muted, fontSize: 11, fontWeight: "800", marginTop: 10 },
  description: { color: palette.muted, fontSize: 14, lineHeight: 25, textAlign: "center", paddingHorizontal: 6 },
  infoCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderRadius: radius.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  infoLabel: { color: palette.muted, fontSize: 12, fontWeight: "800" },
  infoValue: { color: palette.ink, fontSize: 13, fontWeight: "900" },
  link: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 15, borderRadius: radius.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  linkText: { color: palette.ink, fontSize: 13, fontWeight: "800" },
  arrow: { color: palette.brand, fontSize: 25 },
  footer: { color: palette.muted, fontSize: 10, textAlign: "center", marginTop: 18 },
});

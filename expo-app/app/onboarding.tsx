import { useState } from "react";
import { Platform, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useLanguage } from "@/lib/language-preference";
import { premiumScreenPalette as palette, radius, space } from "@/styles/theme";

const slides = {
  ar: [
    { icon: "🚕", title: "مشاويرك أسهل مع ممنون", body: "اطلب سيارة وتابع وصول الكابتن على الخريطة خطوة بخطوة.", chips: ["🚕 تكسي", "📍 تتبع مباشر"] },
    { icon: "🚚", title: "نقل وتوصيل بكل وضوح", body: "اطلب نقل الأغراض أو التوصيل، وشوف تفاصيل العرض قبل الموافقة.", chips: ["🚚 نقل", "📦 توصيل"] },
    { icon: "🛠️", title: "خدمات البيت والحياة اليومية", body: "وصل لأهل الخبرة والخدمات، وتابع طلبك وتواصل من داخل ممنون.", chips: ["🛠️ صيانة", "🍽️ طعام وخدمات"] },
  ],
  ku: [
    { icon: "🚕", title: "گەشتەکانت لەگەڵ مەمنوون ئاسانترە", body: "ئۆتۆمبێل داوا بکە و گەیشتنی شۆفێر لەسەر نەخشە بەدواداچوون بکە.", chips: ["🚕 تاکسی", "📍 شوێنی ڕاستەوخۆ"] },
    { icon: "🚚", title: "گواستنەوە و گەیاندن بە ڕوونی", body: "داوای گواستنەوە بکە و وردەکارییەکانی پێش قبوڵکردن ببینە.", chips: ["🚚 گواستنەوە", "📦 گەیاندن"] },
    { icon: "🛠️", title: "خزمەتگوزاری ماڵ و ژیانی ڕۆژانە", body: "شارەزایان بدۆزەوە، داواکارییەکەت بەدواداچوون بکە و پەیوەندی بکە.", chips: ["🛠️ چاککردن", "🍽️ خواردن و خزمەتگوزاری"] },
  ],
  en: [
    { icon: "🚕", title: "Your rides, made easier", body: "Request a ride and follow your captain live on the map, step by step.", chips: ["🚕 Taxi", "📍 Live tracking"] },
    { icon: "🚚", title: "Transport and delivery, clearly", body: "Request transport or delivery and review the offer details before accepting.", chips: ["🚚 Transport", "📦 Delivery"] },
    { icon: "🛠️", title: "Home and everyday services", body: "Find skilled providers, track your request, and communicate inside Mamnoon.", chips: ["🛠️ Maintenance", "🍽️ Food and services"] },
  ],
};

export default function OnboardingScreen() {
  const { language } = useLanguage();
  const [index, setIndex] = useState(0);
  const lang = language === "en" ? "en" : language === "ku" ? "ku" : "ar";
  const pages = slides[lang];
  const copy = lang === "en"
    ? { skip: "Skip", next: "Next", start: "Get started", footer: "All your services .. in one place" }
    : lang === "ku"
      ? { skip: "بازدان", next: "دواتر", start: "دەست پێبکە", footer: "هەموو خزمەتگوزارییەکانت .. لە یەک شوێن" }
      : { skip: "تخطي", next: "التالي", start: "ابدأ الآن", footer: "كل خدماتك .. في مكان واحد" };

  async function finish() {
    try {
      if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem("mamnoon.onboarding.v1", "done");
      else await SecureStore.setItemAsync("mamnoon.onboarding.v1", "done");
    } finally {
      router.replace("/");
    }
  }

  const current = pages[index];
  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.top}>
        <Text style={styles.brand}>ممنون · Mamnoon</Text>
        <Pressable onPress={() => void finish()} accessibilityRole="button"><Text style={styles.skip}>{copy.skip}</Text></Pressable>
      </View>
      <View style={styles.content}>
        <View style={styles.hero}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroIcon}>{current.icon}</Text>
          <View style={styles.serviceChips}>{current.chips.map(chip => <View key={chip} style={styles.serviceChip}><Text style={styles.serviceChipText}>{chip}</Text></View>)}</View>
        </View>
        <Text style={styles.title}>{current.title}</Text>
        <Text style={styles.body}>{current.body}</Text>
        <Text style={styles.footer}>{copy.footer}</Text>
      </View>
      <View style={styles.bottom}>
        <View style={styles.dots}>{pages.map((page, i) => <View key={page.title} style={[styles.dot, i === index && styles.dotActive]} />)}</View>
        <Pressable onPress={() => index === pages.length - 1 ? void finish() : setIndex(value => value + 1)} style={styles.primary} accessibilityRole="button">
          <Text style={styles.primaryText}>{index === pages.length - 1 ? copy.start : copy.next}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvasSolid },
  top: { paddingHorizontal: space.xl, paddingTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { color: palette.brand, fontSize: 16, fontWeight: "900" },
  skip: { color: palette.muted, fontSize: 13, fontWeight: "800", padding: 8 },
  content: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 26 },
  hero: { width: "100%", maxWidth: 340, height: 255, borderRadius: 30, backgroundColor: palette.brandSoft, alignItems: "center", justifyContent: "center", overflow: "hidden", gap: 22 },
  heroGlow: { position: "absolute", width: 220, height: 220, borderRadius: 110, backgroundColor: "#FFFFFF", opacity: 0.55 },
  heroIcon: { fontSize: 86 },
  serviceChips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, paddingHorizontal: 10 },
  serviceChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  serviceChipText: { color: palette.ink, fontSize: 11, fontWeight: "800" },
  title: { color: palette.ink, fontSize: 24, fontWeight: "900", textAlign: "center", marginTop: 30 },
  body: { color: palette.muted, fontSize: 14, lineHeight: 25, textAlign: "center", marginTop: 12, maxWidth: 330 },
  footer: { color: palette.brand, fontSize: 12, fontWeight: "900", marginTop: 20 },
  bottom: { paddingHorizontal: 24, paddingBottom: 20, gap: 18 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.line },
  dotActive: { width: 23, backgroundColor: palette.brand },
  primary: { minHeight: 54, borderRadius: radius.lg, backgroundColor: palette.brand, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
});

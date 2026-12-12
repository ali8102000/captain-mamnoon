import { useState } from "react";
import { Alert, Text, TouchableOpacity, View, StyleSheet } from "react-native";
import { palette, radius } from "@/styles/theme";
import { AppLanguage, useLanguage } from "@/lib/language-preference";

const OPTIONS: { value: AppLanguage; label: string }[] = [
  { value: "ar", label: "العربية" },
  { value: "ku", label: "کوردی" },
  { value: "en", label: "English" },
];

export function LanguageSettingsSection() {
  const { language, setLanguage } = useLanguage();
  const [saving, setSaving] = useState(false);
  async function chooseLanguage(next: AppLanguage) {
    if (next === language || saving) return;
    setSaving(true);
    try {
      await setLanguage(next);
      const messages = {
        ar: ["تم حفظ اللغة", "تم حفظ اختيارك. أغلق التطبيق وافتحه مجدداً لتطبيق اتجاه الكتابة."],
        ku: ["زمان پاشەکەوت کرا", "زمانەکەت پاشەکەوت کرا. بۆ جێبەجێکردنی ئاراستە، ئەپەکە دابخە و دووبارە بیکەرەوە."],
        en: ["Language saved", "Your choice is saved. Close and reopen the app to apply the text direction."],
      } as const;
      Alert.alert(messages[next][0], messages[next][1]);
    } catch (error) {
      console.warn("[language] Could not save language:", error);
      Alert.alert("تعذر حفظ اللغة", "تحقق من مساحة التخزين وحاول مرة ثانية.");
    } finally { setSaving(false); }
  }
  const copy = language === "en"
    ? { title: "App language", hint: "Choose Arabic, Kurdish, or English. Your choice is saved on this device.", note: "Language and writing direction are saved. Some screens still need their full translations." }
    : language === "ku"
      ? { title: "زمانی ئەپ", hint: "عەرەبی، کوردی یان ئینگلیزی هەڵبژێرە. هەڵبژاردنەکەت لەم ئامێرە پاشەکەوت دەکرێت.", note: "زمان و ئاراستەی نووسین پاشەکەوت دەکرێت. هەندێک شاشە هێشتا پێویستیان بە وەرگێڕانی تەواوە." }
      : { title: "لغة التطبيق", hint: "اختار العربية أو الكردية أو الإنجليزية، وينحفظ اختيارك على هذا الجهاز.", note: "ينحفظ اختيار اللغة واتجاه الكتابة. بعض الشاشات بعدها تحتاج ترجمتها بالكامل." };
  return <View style={styles.card}>
    <Text style={styles.title}>{copy.title}</Text><Text style={styles.hint}>{copy.hint}</Text>
    <View style={styles.options}>{OPTIONS.map((option) => {
      const active = language === option.value;
      return <TouchableOpacity key={option.value} accessibilityRole="button" accessibilityState={{ selected: active, disabled: saving }} disabled={saving} onPress={() => void chooseLanguage(option.value)} style={[styles.option, active && styles.optionActive]}>
        <Text style={[styles.optionText, active && styles.optionTextActive]}>{option.label}{active ? " ✓" : ""}</Text>
      </TouchableOpacity>;
    })}</View>
    <Text style={styles.note}>{copy.note}</Text>
  </View>;
}
const styles = StyleSheet.create({
  card: { backgroundColor: palette.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: palette.line, padding: 14, marginBottom: 18 },
  title: { color: palette.ink, fontSize: 14, fontWeight: "900", textAlign: "right" },
  hint: { color: palette.muted, fontSize: 11, lineHeight: 19, marginTop: 5, textAlign: "right" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  option: { minWidth: 92, flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 11, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.pageCanvas },
  optionActive: { borderColor: palette.brand, backgroundColor: palette.brandSoft },
  optionText: { color: palette.muted, fontSize: 12, fontWeight: "800" },
  optionTextActive: { color: palette.brand },
  note: { color: palette.muted, fontSize: 10, lineHeight: 17, marginTop: 10, textAlign: "right" },
});

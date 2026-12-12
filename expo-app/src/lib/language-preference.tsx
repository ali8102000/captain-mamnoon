import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { I18nManager } from "react-native";

export type AppLanguage = "ar" | "ku" | "en";
type LanguageContextValue = { language: AppLanguage; isRTL: boolean; ready: boolean; setLanguage: (language: AppLanguage) => Promise<void> };
const STORAGE_KEY = "mamnoon.ui-language.v1";
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("ar");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        const selected: AppLanguage = saved === "ar" || saved === "ku" || saved === "en" ? saved : "ar";
        I18nManager.allowRTL(true);
        I18nManager.forceRTL(selected !== "en");
        setLanguageState(selected);
      })
      .catch((error) => console.warn("[language] Could not load saved language:", error))
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  const setLanguage = useCallback(async (next: AppLanguage) => {
    await SecureStore.setItemAsync(STORAGE_KEY, next);
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(next !== "en");
    setLanguageState(next);
  }, []);
  const value = useMemo(() => ({ language, isRTL: language !== "en", ready, setLanguage }), [language, ready, setLanguage]);
  if (!ready) return null;
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}

const COMMON_UI_TRANSLATIONS: Record<string, { en: string; ku: string }> = {
  "رجوع": { en: "Back", ku: "گەڕانەوە" }, "حفظ": { en: "Save", ku: "پاشەکەوت" },
  "إلغاء": { en: "Cancel", ku: "هەڵوەشاندنەوە" }, "تأكيد": { en: "Confirm", ku: "پشتڕاستکردنەوە" },
  "متابعة": { en: "Continue", ku: "بەردەوامبوون" }, "بحث": { en: "Search", ku: "گەڕان" },
  "إرسال": { en: "Send", ku: "ناردن" }, "إرسال الطلب": { en: "Send request", ku: "ناردنی داواکاری" },
  "إرسال رمز التحقق": { en: "Send verification code", ku: "ناردنی کۆدی پشتڕاستکردنەوە" },
  "تسجيل الدخول": { en: "Sign in", ku: "چوونەژوورەوە" }, "تسجيل الخروج": { en: "Sign out", ku: "چوونەدەرەوە" },
  "إعادة المحاولة": { en: "Try again", ku: "دووبارە هەوڵبدەرەوە" }, "حذف": { en: "Delete", ku: "سڕینەوە" },
  "تعديل": { en: "Edit", ku: "دەستکاریکردن" }, "إغلاق": { en: "Close", ku: "داخستن" },
  "موافق": { en: "OK", ku: "باشە" }, "التالي": { en: "Next", ku: "دواتر" },
  "السابق": { en: "Previous", ku: "پێشوو" }, "تم": { en: "Done", ku: "تەواو" },
  "جارٍ التحميل...": { en: "Loading...", ku: "بارکردن..." }, "جاري التحميل...": { en: "Loading...", ku: "بارکردن..." },
  "جارٍ الحفظ...": { en: "Saving...", ku: "پاشەکەوتکردن..." }, "جارٍ الإرسال...": { en: "Sending...", ku: "ناردن..." },
  "اختيار صورة": { en: "Choose image", ku: "هەڵبژاردنی وێنە" }, "اختيار صورة من الجهاز": { en: "Choose image from device", ku: "هەڵبژاردنی وێنە لە ئامێر" },
  "تغيير الصورة": { en: "Change image", ku: "گۆڕینی وێنە" }, "حذف الصورة": { en: "Delete image", ku: "سڕینەوەی وێنە" },
  "موقعي": { en: "My location", ku: "شوێنی من" }, "تحديد موقعي الحالي": { en: "Use my current location", ku: "دیاریکردنی شوێنی ئێستام" },
  "اختر المحافظة": { en: "Choose governorate", ku: "پارێزگا هەڵبژێرە" }, "حدد موقع الانطلاق": { en: "Set pickup location", ku: "شوێنی دەستپێک دیاری بکە" },
  "تأكيد موقع الانطلاق": { en: "Confirm pickup location", ku: "پشتڕاستکردنەوەی شوێنی دەستپێک" },
  "حدد الوجهة": { en: "Set destination", ku: "شوێنی گەیشتن دیاری بکە" }, "اطلب الآن": { en: "Order now", ku: "داوا بکە ئێستا" },
  "الكل": { en: "All", ku: "هەموو" }, "نشط": { en: "Active", ku: "چالاک" }, "منتهي": { en: "Completed", ku: "تەواوبوو" },
  "الرسائل": { en: "Messages", ku: "پەیامەکان" }, "الطلبات": { en: "Orders", ku: "داواکارییەکان" },
  "حسابي": { en: "Account", ku: "هەژمار" }, "الرئيسية": { en: "Home", ku: "سەرەتا" },
  "رقم الهاتف": { en: "Phone number", ku: "ژمارەی تەلەفۆن" }, "رمز التحقق": { en: "Verification code", ku: "کۆدی پشتڕاستکردنەوە" },
  "مفعل": { en: "Enabled", ku: "چالاک" }, "مفعّل": { en: "Enabled", ku: "چالاک" }, "متوقف": { en: "Off", ku: "ناچالاک" },
  "مكتوم": { en: "Muted", ku: "بێدەنگ" }, "نهاري": { en: "Light", ku: "ڕووناک" }, "ليلي": { en: "Dark", ku: "تاریک" },
};
export function translateUiText(value: string | undefined, language: AppLanguage): string | undefined {
  if (value == null || language === "ar") return value;
  const translated = COMMON_UI_TRANSLATIONS[value];
  return translated ? translated[language] : value;
}

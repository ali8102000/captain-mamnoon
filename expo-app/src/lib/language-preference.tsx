import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { I18nManager } from "react-native";

export type AppLanguage = "ar" | "ku" | "en";

type LanguageContextValue = {
  language: AppLanguage;
  isRTL: boolean;
  ready: boolean;
  setLanguage: (language: AppLanguage) => Promise<void>;
};

const STORAGE_KEY = "mamnoon.ui-language.v1";
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("ar");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (!active) return;
        const selected: AppLanguage = saved === "ar" || saved === "ku" || saved === "en" ? saved : "ar";
        setLanguageState(selected);
        I18nManager.allowRTL(true);
        I18nManager.forceRTL(selected !== "en");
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

  const value = useMemo(() => ({
    language,
    isRTL: language !== "en",
    ready,
    setLanguage,
  }), [language, ready, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}

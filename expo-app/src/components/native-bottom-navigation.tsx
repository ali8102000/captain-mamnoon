import { Pressable, StyleSheet, Text, View, Platform } from "react-native";
import { usePathname } from "expo-router";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { palette } from "@/styles/theme";
import { safeNavigate } from "@/lib/safe-navigation";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-preference";
import { getBottomNavigationLayout } from "@/lib/native-bottom-navigation-layout";

type Tab = { path: string; icon: "home" | "clipboard" | "message" | "user" };
const tabs: Tab[] = [
  { path: "/home", icon: "home" },
  { path: "/history", icon: "clipboard" },
  { path: "/messages", icon: "message" },
  { path: "/profile", icon: "user" },
];
const labels = {
  ar: { home: "الرئيسية", clipboard: "الطلبات", message: "الرسائل", user: "حسابي" },
  ku: { home: "سەرەتا", clipboard: "داواکارییەکان", message: "پەیامەکان", user: "هەژمار" },
  en: { home: "Home", clipboard: "Orders", message: "Messages", user: "Account" },
};
function NavigationIcon({ name, color }: { name: Tab["icon"]; color: string }) {
  const common = { stroke: color, strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" as const };
  if (name === "home") return <Svg width={26} height={26} viewBox="0 0 24 24"><Path {...common} d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-6h6v6" /></Svg>;
  if (name === "clipboard") return <Svg width={26} height={26} viewBox="0 0 24 24"><Rect {...common} x="5" y="4" width="14" height="18" rx="2" /><Path {...common} d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h4" /></Svg>;
  if (name === "message") return <Svg width={26} height={26} viewBox="0 0 24 24"><Path {...common} d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></Svg>;
  return <Svg width={26} height={26} viewBox="0 0 24 24"><Circle {...common} cx="12" cy="8" r="4" /><Path {...common} d="M4 21a8 8 0 0 1 16 0" /></Svg>;
}

export function NativeBottomNavigation() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const { activeRole, roles } = useAuth();
  const selectedRole = activeRole && roles.includes(activeRole) ? activeRole : roles.includes("customer") ? "customer" : roles[0] || "customer";
  const layout = getBottomNavigationLayout({
    pathname,
    selectedRole,
    platform: Platform.OS,
    bottomInset: insets.bottom,
  });
  if (!layout.visible) return null;

  const containerStyle = layout.mode === "overlay"
    ? [styles.positioner, styles.overlayPositioner, { bottom: layout.bottom }]
    : [styles.positioner, styles.flowPositioner, { paddingBottom: layout.paddingBottom }];

  return (
    <View pointerEvents="box-none" style={containerStyle}>
      <View style={styles.bar}>
        {tabs.map((tab) => {
          const active = pathname === tab.path || pathname.startsWith(tab.path + "/");
          const color = active ? palette.brand : palette.muted;
          const label = labels[language][tab.icon];
          return (
            <Pressable
              key={tab.path}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: active }}
              onPress={() => { if (!active) safeNavigate(tab.path as never); }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <NavigationIcon name={tab.icon} color={color} />
              <Text style={[styles.label, { color }, active && styles.activeLabel]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: { width: "100%", paddingHorizontal: 12 },
  overlayPositioner: { position: "absolute", left: 0, right: 0, zIndex: 50, elevation: 50 },
  flowPositioner: { paddingTop: 8 },
  bar: { flexDirection: "row", alignItems: "center", backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 16, overflow: "hidden", shadowColor: "#08101A", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 7 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, minHeight: 78, paddingVertical: 15 },
  pressed: { opacity: 0.72 },
  label: { fontSize: 13, lineHeight: 18, fontFamily: "Tajawal_700Bold", fontWeight: "700" },
  activeLabel: { fontFamily: "Tajawal_800ExtraBold", fontWeight: "800" },
});

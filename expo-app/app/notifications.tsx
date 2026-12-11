import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-preference";
import { supabase } from "@/lib/supabase";
import { premiumScreenPalette as palette, radius, space } from "@/styles/theme";

type Notice = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

type FilterKey = "all" | "requests" | "offers" | "system";

function categoryFor(type: string): FilterKey {
  const key = type.toLowerCase();
  if (/(offer|bid|coupon|promo|discount|reward)/.test(key)) return "offers";
  if (/(request|trip|ride|service|order|driver|worker|accepted|arrived|completed|cancel)/.test(key)) return "requests";
  return "system";
}

function iconFor(type: string) {
  const key = type.toLowerCase();
  if (/(accepted|assigned)/.test(key)) return "✓";
  if (/(arrived|location|near)/.test(key)) return "📍";
  if (/(offer|coupon|promo|discount)/.test(key)) return "🎁";
  if (/(rating|review)/.test(key)) return "⭐";
  if (/(message|chat)/.test(key)) return "💬";
  if (/(wallet|payment|cash)/.test(key)) return "💳";
  return "🔔";
}

function timeLabel(value: string, language: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return language === "en" ? "Now" : language === "ku" ? "ئێستا" : "الآن";
  if (minutes < 60) return language === "en" ? `${minutes}m ago` : language === "ku" ? `${minutes} خولەک پێش` : `قبل ${minutes} د`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return language === "en" ? `${hours}h ago` : language === "ku" ? `${hours} کاتژمێر پێش` : `قبل ${hours} س`;
  const days = Math.floor(hours / 24);
  return language === "en" ? `${days}d ago` : language === "ku" ? `${days} ڕۆژ پێش` : `قبل ${days} يوم`;
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const [items, setItems] = useState<Notice[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const copy = language === "en" ? {
    title: "Notifications", subtitle: "Your latest account and request updates",
    all: "All", requests: "Requests", offers: "Offers", system: "System",
    empty: "No notifications yet", emptyHint: "Updates about your requests and account will appear here.",
    retry: "Try again", markAll: "Mark all as read", read: "Read", unread: "New",
    failed: "Could not load notifications.", loadMore: "Show more",
  } : language === "ku" ? {
    title: "ئاگادارکردنەوەکان", subtitle: "دوایین نوێکارییەکانی هەژمار و داواکارییەکانت",
    all: "هەموو", requests: "داواکارییەکان", offers: "ئۆفەرەکان", system: "سیستەم",
    empty: "هێشتا ئاگادارکردنەوە نییە", emptyHint: "نوێکارییەکانی داواکاری و هەژمارت لێرە دەردەکەون.",
    retry: "دووبارە هەوڵبدەوە", markAll: "هەمووی بخوێنەوە", read: "خوێندراوەتەوە", unread: "نوێ",
    failed: "نەتوانرا ئاگادارکردنەوەکان باربکرێن.", loadMore: "زیاتر پیشان بدە",
  } : {
    title: "الإشعارات", subtitle: "آخر تحديثات حسابك وطلباتك",
    all: "الكل", requests: "الطلبات", offers: "العروض", system: "النظام",
    empty: "ما عندك إشعارات حالياً", emptyHint: "تحديثات الطلبات والحساب راح تظهر هنا.",
    retry: "إعادة المحاولة", markAll: "تعليم الكل كمقروء", read: "مقروء", unread: "جديد",
    failed: "تعذر تحميل الإشعارات.", loadMore: "عرض المزيد",
  };

  const load = useCallback(async (quiet = false) => {
    if (!user?.id) { setItems([]); setLoading(false); return; }
    if (quiet) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const { data, error: queryError } = await (supabase as any)
        .from("notifications")
        .select("id,type,title,body,link,data,read_at,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (queryError) throw queryError;
      setItems((data ?? []) as Notice[]);
    } catch (e: any) {
      setError(e?.message || copy.failed);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, copy.failed]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(`notifications-inbox-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => { void load(true); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const visibleItems = useMemo(() => filter === "all" ? items : items.filter(item => categoryFor(item.type) === filter), [items, filter]);
  const unreadCount = items.filter(item => !item.read_at).length;

  async function markRead(item: Notice) {
    if (!user?.id || item.read_at) return;
    const readAt = new Date().toISOString();
    const { error: updateError } = await (supabase as any).from("notifications")
      .update({ read_at: readAt }).eq("id", item.id).eq("user_id", user.id);
    if (updateError) { Alert.alert(copy.title, updateError.message); return; }
    setItems(current => current.map(entry => entry.id === item.id ? { ...entry, read_at: readAt } : entry));
  }

  async function markAllRead() {
    if (!user?.id || unreadCount === 0) return;
    const readAt = new Date().toISOString();
    const { error: updateError } = await (supabase as any).from("notifications")
      .update({ read_at: readAt }).eq("user_id", user.id).is("read_at", null);
    if (updateError) { Alert.alert(copy.title, updateError.message); return; }
    setItems(current => current.map(entry => entry.read_at ? entry : { ...entry, read_at: readAt }));
  }

  async function openNotice(item: Notice) {
    await markRead(item);
    const target = item.link?.trim();
    if (target?.startsWith("/") && !target.startsWith("//")) router.push(target as never);
  }

  const filters: { key: FilterKey; label: string }[] = [
    { key: "all", label: copy.all }, { key: "requests", label: copy.requests },
    { key: "offers", label: copy.offers }, { key: "system", label: copy.system },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="رجوع"><Text style={styles.backText}>‹</Text></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.subtitle}>{copy.subtitle}</Text>
        </View>
        {unreadCount > 0 && <View style={styles.countBadge}><Text style={styles.countText}>{unreadCount > 99 ? "99+" : unreadCount}</Text></View>}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {filters.map(item => <Pressable key={item.key} onPress={() => setFilter(item.key)} style={[styles.filterChip, filter === item.key && styles.filterChipActive]}><Text style={[styles.filterText, filter === item.key && styles.filterTextActive]}>{item.label}</Text></Pressable>)}
      </ScrollView>
      <View style={styles.actionsRow}>
        <Text style={styles.listHeading}>{copy.title}</Text>
        {unreadCount > 0 && <Pressable onPress={() => void markAllRead()}><Text style={styles.markAll}>{copy.markAll}</Text></Pressable>}
      </View>
      {loading ? <View style={styles.center}><ActivityIndicator color={palette.brand} size="large" /></View> : error ? (
        <View style={styles.center}><Text style={styles.error}>{copy.failed}</Text><Pressable onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>{copy.retry}</Text></Pressable></View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={palette.brand} />}>
          {visibleItems.length === 0 ? <View style={styles.empty}><Text style={styles.emptyIcon}>🔔</Text><Text style={styles.emptyTitle}>{copy.empty}</Text><Text style={styles.emptyHint}>{copy.emptyHint}</Text></View> :
            visibleItems.map(item => <Pressable key={item.id} onPress={() => void openNotice(item)} style={[styles.noticeCard, !item.read_at && styles.noticeUnread]}>
              <View style={styles.noticeIcon}><Text style={styles.noticeIconText}>{iconFor(item.type)}</Text></View>
              <View style={{ flex: 1, gap: 5 }}>
                <View style={styles.noticeTitleRow}><Text style={styles.noticeTitle}>{item.title}</Text>{!item.read_at && <View style={styles.newDot} />}</View>
                {!!item.body && <Text style={styles.noticeBody}>{item.body}</Text>}
                <Text style={styles.noticeTime}>{timeLabel(item.created_at, language)}</Text>
              </View>
            </Pressable>)
          }
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvasSolid },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: 14 },
  backButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center" },
  backText: { color: palette.brand, fontSize: 30, lineHeight: 32, fontWeight: "700" },
  title: { color: palette.ink, fontSize: 23, fontWeight: "900", textAlign: "right" },
  subtitle: { color: palette.muted, fontSize: 11, marginTop: 4, textAlign: "right" },
  countBadge: { minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 7, backgroundColor: palette.brand, alignItems: "center", justifyContent: "center" },
  countText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  filters: { gap: 8, paddingHorizontal: space.lg, paddingBottom: 14 },
  filterChip: { paddingHorizontal: 17, paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  filterChipActive: { backgroundColor: palette.brand, borderColor: palette.brand },
  filterText: { color: palette.muted, fontSize: 12, fontWeight: "800" },
  filterTextActive: { color: "#FFFFFF" },
  actionsRow: { paddingHorizontal: space.lg, paddingVertical: 11, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  listHeading: { color: palette.ink, fontSize: 15, fontWeight: "900" },
  markAll: { color: palette.brand, fontSize: 11, fontWeight: "900" },
  list: { padding: space.lg, gap: 10, flexGrow: 1 },
  noticeCard: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: radius.lg, padding: 14 },
  noticeUnread: { borderColor: palette.brand, backgroundColor: palette.brandSoft + "66" },
  noticeIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: palette.brandSoft, alignItems: "center", justifyContent: "center" },
  noticeIconText: { fontSize: 19 },
  noticeTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  noticeTitle: { flex: 1, color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "right" },
  newDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.brand },
  noticeBody: { color: palette.muted, fontSize: 12, lineHeight: 19, textAlign: "right" },
  noticeTime: { color: palette.muted, fontSize: 10, textAlign: "right" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 35, gap: 9 },
  emptyIcon: { fontSize: 36 },
  emptyTitle: { color: palette.ink, fontSize: 16, fontWeight: "900" },
  emptyHint: { color: palette.muted, fontSize: 12, lineHeight: 20, textAlign: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  error: { color: palette.muted, textAlign: "center", fontSize: 13 },
  retry: { backgroundColor: palette.brand, paddingHorizontal: 22, paddingVertical: 11, borderRadius: radius.md },
  retryText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
});

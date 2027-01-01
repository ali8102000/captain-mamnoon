import { useState, useEffect, useCallback, useRef } from "react";
import { router } from "expo-router";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Alert, AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius } from "@/styles/theme";
import { useLanguage } from "@/lib/language-preference";
import { ChatListSkeleton } from "@/components/skeleton";

const PAGE_SIZE = 20;

type ChatListItem = {
  id: string;
  request_id: string;
  created_at: string;
  other: { full_name: string | null; phone: string | null } | null;
  request: { type: string; status: string } | null;
};

export default function MessagesScreen() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ui = language === "en" ? { title: "Messages", offline: "Showing conversations saved from your last connection; they may be out of date.", offlineTitle: "You are offline", supportOffline: "Contacting Mamnoon administration requires an internet connection.", support: "Message Mamnoon support", loading: "Loading...", emptyTitle: "No conversations", emptyHint: "Conversations will appear here when you start a request", chatOffline: "Opening chats and messages requires an internet connection.", user: "User", vehicle: "Vehicle" } : language === "ku" ? { title: "پەیامەکان", offline: "گفتوگۆ پاشەکەوتکراوەکانی دوا پەیوەندی پیشان دەدرێن؛ لەوانەیە نوێ نەبن.", offlineTitle: "ئۆفلاینیت", supportOffline: "پەیوەندی بە بەڕێوەبەرایەتی ممنون پێویستی بە ئینتەرنێت هەیە.", support: "پەیوەندی بە پشتگیری ممنون", loading: "بارکردن...", emptyTitle: "هیچ گفتوگۆیەک نییە", emptyHint: "کاتێک داواکارییەک دەست پێ بکەیت گفتوگۆکان لێرە دەردەکەون", chatOffline: "کردنەوەی گفتوگۆ و پەیامەکان پێویستی بە ئینتەرنێت هەیە.", user: "بەکارهێنەر", vehicle: "ئۆتۆمبێل" } : { title: "الرسائل", offline: "تعرض محادثات محفوظة من آخر اتصال، وقد لا تكون محدثة.", offlineTitle: "أنت دون اتصال", supportOffline: "مراسلة إدارة ممنون تحتاج إلى اتصال بالإنترنت.", support: "مراسلة إدارة ممنون", loading: "جاري التحميل...", emptyTitle: "لا توجد محادثات", emptyHint: "ستظهر المحادثات هنا عند بدء طلب", chatOffline: "فتح المحادثة والرسائل يحتاج إلى اتصال بالإنترنت.", user: "مستخدم", vehicle: "سيارة" };
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usingCachedData, setUsingCachedData] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const realtimeRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadChats = useCallback(async (page = 0, append = false) => {
    if (!user?.id) {
      setChats([]);
      setUsingCachedData(false);
      setLoading(false);
      return;
    }
    const cacheKey = `mamnoon-chats-v1_${user.id}`;
    try {
      const [
        { data: activeRequests, error: activeError },
        { data: memberships, error: membershipError },
      ] = await Promise.all([
        supabase
          .from("service_requests")
          .select("id")
          .or(`customer_id.eq.${user.id},provider_id.eq.${user.id}`)
          .in("status", ["pending", "searching", "accepted", "in_progress"]),
        (supabase as any)
          .from("service_request_providers")
          .select("request_id")
          .eq("provider_id", user.id),
      ]);
      if (activeError) throw activeError;
      if (membershipError) console.warn("[messages] Team chat memberships unavailable:", membershipError.message);
      const teamIds = [...new Set((memberships ?? []).map((row: any) => String(row.request_id)))];
      let activeTeamIds: string[] = [];
      if (teamIds.length) {
        const { data: teamActiveRows, error: teamActiveError } = await supabase
          .from("service_requests")
          .select("id")
          .in("id", teamIds)
          .in("status", ["pending", "searching", "accepted", "in_progress"]);
        if (!teamActiveError) activeTeamIds = (teamActiveRows ?? []).map((request) => request.id);
        else console.warn("[messages] Active team chats unavailable:", teamActiveError.message);
      }
      const activeIds = [...new Set([
        ...(activeRequests ?? []).map((request) => request.id),
        ...activeTeamIds,
      ])];
      if (!activeIds.length) {
        setChats([]);
        setUsingCachedData(false);
        await SecureStore.setItemAsync(cacheKey, "[]").catch(() => {});
        setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("chats")
        .select("id, request_id, customer_id, provider_id, created_at, request:service_requests(type, status)")
        .in("request_id", activeIds)
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (error || !data) throw error ?? new Error("تعذر تحميل المحادثات");
      setHasMore(data.length === PAGE_SIZE);
      const otherIds = [...new Set(data.map((chat) =>
        chat.customer_id === user.id ? chat.provider_id : chat.customer_id
      ))];
      const { data: profiles, error: profilesError } = otherIds.length
        ? await supabase.from("profiles").select("id, full_name, phone").in("id", otherIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
      const rows = data.map((chat) => ({
        id: chat.id,
        request_id: chat.request_id,
        request: Array.isArray(chat.request) ? chat.request[0] ?? null : chat.request,
        other: profileById.get(chat.customer_id === user.id ? chat.provider_id : chat.customer_id) ?? null,
      })) as ChatListItem[];
      setChats((current) => append ? [...current, ...rows.filter((row) => !current.some((item) => item.id === row.id))] : rows);
      setUsingCachedData(false);
      await SecureStore.setItemAsync(cacheKey, JSON.stringify(rows)).catch((cacheError) => {
        console.warn("[offline] Could not save chat list:", cacheError);
      });
    } catch (error) {
      console.warn("[offline] Chat list unavailable; restoring saved entries.", error);
      try {
        const raw = await SecureStore.getItemAsync(cacheKey);
        const saved = raw ? JSON.parse(raw) : [];
        setChats(Array.isArray(saved) ? saved as ChatListItem[] : []);
      } catch {
        setChats([]);
      }
      setUsingCachedData(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  const scheduleRealtimeRefresh = useCallback(() => {
    if (realtimeRefreshTimer.current) clearTimeout(realtimeRefreshTimer.current);
    realtimeRefreshTimer.current = setTimeout(() => {
      realtimeRefreshTimer.current = null;
      if (AppState.currentState === "active") void loadChats(0, false);
    }, 250);
  }, [loadChats]);

  useEffect(() => {
    void loadChats();
    if (!user?.id) return;
    const userId = user.id;
    const sub = supabase
      .channel(`chats-list:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `customer_id=eq.${userId}` }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "chats", filter: `provider_id=eq.${userId}` }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "service_requests", filter: `customer_id=eq.${userId}` }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "service_requests", filter: `provider_id=eq.${userId}` }, scheduleRealtimeRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "service_request_providers", filter: `provider_id=eq.${userId}` }, scheduleRealtimeRefresh)
      .subscribe();
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") scheduleRealtimeRefresh();
    });
    return () => {
      if (realtimeRefreshTimer.current) clearTimeout(realtimeRefreshTimer.current);
      realtimeRefreshTimer.current = null;
      appStateSubscription.remove();
      void supabase.removeChannel(sub);
    };
  }, [loadChats, scheduleRealtimeRefresh, user?.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    setHasMore(true);
    await loadChats(0, false);
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    await loadChats(Math.floor(chats.length / PAGE_SIZE), true);
    setLoadingMore(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ui.title}</Text>
      {usingCachedData && (
        <View style={styles.offlineNotice}>
          <Text style={styles.offlineNoticeText}>{ui.offline}</Text>
        </View>
      )}
      <TouchableOpacity
        onPress={() => {
          if (usingCachedData) {
            Alert.alert(ui.offlineTitle, ui.supportOffline);
            return;
          }
          router.push("/support-chat");
        }}
        style={styles.supportButton}
      ><Text style={styles.supportButtonText}>{ui.support}</Text></TouchableOpacity>
        {loading ? (
          <ChatListSkeleton />
        ) : chats.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{ui.emptyTitle}</Text>
            <Text style={styles.emptySub}>{ui.emptyHint}</Text>
          </View>
        ) : (
          <FlatList
            data={chats}
            keyExtractor={(chat) => chat.id}
            renderItem={({ item: chat }) => (
            <TouchableOpacity
              key={chat.id}
              style={styles.chatCard}
              onPress={() => {
                if (usingCachedData) {
                  Alert.alert(ui.offlineTitle, ui.chatOffline);
                  return;
                }
                router.push({ pathname: "/request/[id]", params: { id: chat.request_id } });
              }}
              activeOpacity={0.85}
            >
              <View style={styles.chatAvatar}>
                <Text style={styles.chatAvatarText}>{(chat.other?.full_name || "؟")[0]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.chatName}>{chat.other?.full_name || ui.user}</Text>
                {!!chat.other?.phone && <Text style={styles.chatPhone}>{chat.other.phone}</Text>}
                <Text style={styles.chatType}>
                  {chat.request?.type === "taxi" ? `🚕 ${ui.vehicle}` : `🔧 ${chat.request?.type || ""}`}
                </Text>
              </View>
              <Text style={styles.chatArrow}>←</Text>
            </TouchableOpacity>
            )}
            onEndReached={loadMore}
            onEndReachedThreshold={0.4}
            contentContainerStyle={{ paddingBottom: 104 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListFooterComponent={loadingMore ? <ChatListSkeleton rows={1} /> : undefined}
          />
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1220", paddingHorizontal: 20, paddingTop: 52 },
  title: { fontSize: 27, fontWeight: "900", color: "#F8FAFC", marginBottom: 20 },
  offlineNotice: { padding: 11, borderRadius: radius.md, backgroundColor: "#1E293B", borderWidth: 1, borderColor: "#475569", marginBottom: 14 },
  offlineNoticeText: { color: "#E2E8F0", fontSize: 11, fontWeight: "700", textAlign: "right" },
  supportButton: { backgroundColor: "#2563EB", borderRadius: radius.md, padding: 15, marginBottom: 16 },
  supportButtonText: { color: palette.white, fontWeight: "900", textAlign: "center" },
  empty: { textAlign: "center", color: "#94A3B8", marginTop: 40 },
  emptyBox: { alignItems: "center", paddingTop: 60 },
  emptyTitle: { fontSize: 17, fontWeight: "900", color: "#F8FAFC" },
  emptySub: { fontSize: 12, color: "#94A3B8", marginTop: 5 },
  chatCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#111827", borderRadius: radius.lg, padding: 16, marginBottom: 10, gap: 12, borderWidth: 1, borderColor: "#334155" },
  chatAvatar: { width: 48, height: 48, borderRadius: 17, backgroundColor: "#2563EB", alignItems: "center", justifyContent: "center" },
  chatAvatarText: { fontSize: 20, fontWeight: "900", color: palette.white },
  chatName: { fontSize: 15, fontWeight: "900", color: "#F8FAFC" },
  chatPhone: { fontSize: 11, color: "#94A3B8", marginTop: 2, writingDirection: "ltr", textAlign: "left" },
  chatType: { fontSize: 12, color: "#CBD5E1", marginTop: 3 },
  chatArrow: { fontSize: 20, color: "#60A5FA" },
});

import { useState, useEffect, useCallback } from "react";
import { router } from "expo-router";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert } from "react-native";
import { Image } from "expo-image";
import * as SecureStore from "expo-secure-store";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius } from "@/styles/theme";
import { useLanguage } from "@/lib/language-preference";

type HistoryRequest = {
  id: string;
  type: string;
  status: string;
  created_at: string;
  price_estimate: number | null;
  request_code?: string | null;
  pickup_text?: string | null;
  dest_text?: string | null;
  attachment_url?: string | null;
  person_avatar_url?: string | null;
  cancelled_by?: string | null;
  cancellation_reason?: string | null;
  customer_id?: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  searching: "بحث",
  pending: "بانتظار",
  accepted: "مقبول",
  in_progress: "قيد التنفيذ",
  completed: "مكتمل",
  cancelled: "ملغي",
};
const STATUS_COLORS: Record<string, string> = {
  searching: "#f59e0b",
  pending: "#f59e0b",
  accepted: "#2563eb",
  in_progress: "#2563eb",
  completed: "#16a34a",
  cancelled: "#dc2626",
};

export default function HistoryScreen() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ui = language === "en" ? { title: "Trip and service history", subtitle: "Your previous and completed requests are saved here", offline: "Showing data saved from your last connection; it may be out of date.", lastHour: "Last hour", allRequests: "All requests", all: "All", active: "Active", done: "Completed", empty: "No requests", emptyHint: "Your requests will appear here", offlineTitle: "You are offline", offlineDetail: "Full request details require an internet connection.", photo: "Work photo", taxi: "Taxi trip", trip: "Trip", from: "From:", to: "To:", tripNumber: "Trip number:", cancelled: "Cancelled by", lastCancelled: "Last cancellation", system: "System", customer: "Customer", provider: "Driver / service provider", reason: "Reason:", notRecorded: "Not recorded" } : language === "ku" ? { title: "مێژووی گەشت و خزمەتگوزاری", subtitle: "داواکارییە پێشووتر و تەواوبووەکانت لێرە پاشەکەوت دەکرێن", offline: "داتای پاشەکەوتکراوی دوا پەیوەندی پیشان دەدرێت؛ لەوانەیە نوێ نەبێت.", lastHour: "کاتژمێری ڕابردوو", allRequests: "هەموو داواکارییەکان", all: "هەموو", active: "چالاک", done: "تەواوبوو", empty: "هیچ داواکارییەک نییە", emptyHint: "داواکارییەکانت لێرە دەردەکەون", offlineTitle: "ئۆفلاینیت", offlineDetail: "بینینی وردەکاری تەواوی داواکاری پێویستی بە ئینتەرنێت هەیە.", photo: "وێنەی کار", taxi: "گەشتی تاکسی", trip: "گەشت", from: "لە:", to: "بۆ:", tripNumber: "ژمارەی گەشت:", cancelled: "هەڵوەشێنراوەتەوە لەلایەن", lastCancelled: "دوایین هەڵوەشاندنەوە", system: "سیستەم", customer: "کڕیار", provider: "شۆفێر / پێشکەشکاری خزمەتگوزاری", reason: "هۆکار:", notRecorded: "تۆمار نەکراوە" } : { title: "سجل الرحلات والخدمات", subtitle: "كل طلباتك السابقة والمنتهية محفوظة هنا", offline: "تعرض بيانات محفوظة من آخر اتصال، وقد لا تكون محدثة.", lastHour: "آخر ساعة", allRequests: "كل الطلبات", all: "الكل", active: "نشط", done: "منتهي", empty: "لا توجد طلبات", emptyHint: "ستظهر طلباتك هنا", offlineTitle: "أنت دون اتصال", offlineDetail: "تفاصيل الطلب الكاملة تحتاج إلى اتصال بالإنترنت.", photo: "صورة العمل", taxi: "رحلة تكسي", trip: "رحلة", from: "من:", to: "إلى:", tripNumber: "رقم الرحلة:", cancelled: "ألغى الرحلة", lastCancelled: "آخر اعتذار عن الرحلة", system: "النظام", customer: "الزبون", provider: "السائق / مقدم الخدمة", reason: "السبب:", notRecorded: "غير مسجل" };
  const statusLabels = language === "en" ? { searching: "Searching", pending: "Pending", accepted: "Accepted", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" } : language === "ku" ? { searching: "بەدواداگەڕان", pending: "چاوەڕوان", accepted: "پەسەندکرا", in_progress: "لە جێبەجێکردندایە", completed: "تەواوبوو", cancelled: "هەڵوەشێنراوە" } : STATUS_LABELS;
  const [requests, setRequests] = useState<HistoryRequest[]>([]);
  const [tab, setTab] = useState<"all" | "active" | "done">("all");
  const [showAllRequests, setShowAllRequests] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [usingCachedData, setUsingCachedData] = useState(false);

  const load = useCallback(async (offset = 0, append = false) => {
    if (!user?.id) {
      setRequests([]);
      setUsingCachedData(false);
      setHasMore(false);
      setInitialLoading(false);
      setLoadingMore(false);
      return;
    }
    const cacheKey = `mamnoon-history-v1_${user.id}`;
    if (append) setLoadingMore(true);
    else if (offset === 0) setInitialLoading(true);
    try {
      const { data: baseRows, error } = await (supabase as any).rpc("get_my_request_history", {
        p_limit: 20,
        p_offset: offset,
      });
      if (error) throw error;
      const historyRows = (baseRows ?? []) as any[];
      setHasMore(historyRows.length === 20);
      setNextOffset(offset + 20);

      const otherIds = [...new Set<string>(historyRows.map((row: any) =>
        String(row.customer_id === user.id ? row.provider_id : row.customer_id || ""),
      ).filter(Boolean))];
      const { data: profiles } = otherIds.length
        ? await supabase.from("profiles").select("id,avatar_url").in("id", otherIds)
        : { data: [] };
      const avatarById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile.avatar_url]));

      // Batch sign all page attachments in one Storage call (no per-row request fan-out).
      const attachmentPaths = [...new Set<string>(
        historyRows.map((row: any) => row.attachment_path).filter(Boolean),
      )];
      const { data: signedAttachments, error: signedAttachmentsError } = attachmentPaths.length
        ? await supabase.storage.from("request-attachments").createSignedUrls(attachmentPaths, 60 * 30)
        : { data: [], error: null };
      if (signedAttachmentsError) {
        console.warn("[history] Attachment URL batch failed:", signedAttachmentsError.message);
      }
      const attachmentUrlByPath = new Map(
        (signedAttachments ?? []).map((item: any) => [item.path, item.signedUrl]),
      );
      const rows = historyRows.map((row: any) => {
        const otherId = row.customer_id === user.id ? row.provider_id : row.customer_id;
        return {
          ...row,
          attachment_url: row.attachment_path ? attachmentUrlByPath.get(row.attachment_path) ?? null : null,
          person_avatar_url: otherId ? avatarById.get(otherId) ?? null : null,
        };
      }) as HistoryRequest[];

      setRequests(current => {
        if (!append) return rows;
        const merged = new Map(current.map(row => [row.id, row]));
        rows.forEach(row => merged.set(row.id, row));
        return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      });
      setUsingCachedData(false);
      setInitialLoading(false);
      setLoadingMore(false);
      try {
        const previous = append ? await SecureStore.getItemAsync(cacheKey) : null;
        const cachedRows = previous ? JSON.parse(previous) as HistoryRequest[] : [];
        const mergedCache = append ? new Map([...cachedRows, ...rows].map(row => [row.id, row])) : new Map(rows.map(row => [row.id, row]));
        await SecureStore.setItemAsync(cacheKey, JSON.stringify([...mergedCache.values()].slice(0, 500).map(({ attachment_url, ...row }) => row)));
      } catch (cacheError) {
        console.warn("[offline] Could not save request history:", cacheError);
      }
    } catch (error) {
      console.warn("[offline] Request history unavailable; restoring saved entries.", error);
      if (!append) {
        try {
          const raw = await SecureStore.getItemAsync(cacheKey);
          const saved = raw ? JSON.parse(raw) : [];
          setRequests(Array.isArray(saved) ? saved as HistoryRequest[] : []);
        } catch {
          setRequests([]);
        }
        setUsingCachedData(true);
      }
      setHasMore(false);
      setInitialLoading(false);
      setLoadingMore(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void load(0, false);
  }, [load]);
  const tabRequests = tab === "active"
    ? requests.filter((request) => ["searching", "pending", "accepted", "in_progress"].includes(request.status))
    : tab === "done"
      ? requests.filter((request) => ["completed", "cancelled"].includes(request.status))
      : requests;
  const visibleRequests = tabRequests;

  const loadMore = () => {
    if (hasMore && !loadingMore) void load(nextOffset, true);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load(0, false);
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ui.title}</Text>
      <Text style={styles.subtitle}>{ui.subtitle}</Text>
      {usingCachedData && (
        <View style={styles.offlineNotice}>
          <Text style={styles.offlineNoticeText}>{ui.offline}</Text>
        </View>
      )}
      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, !showAllRequests && styles.tabActive]} onPress={() => setShowAllRequests(false)}>
          <Text style={[styles.tabText, !showAllRequests && styles.tabTextActive]}>{ui.lastHour}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, showAllRequests && styles.tabActive]} onPress={() => setShowAllRequests(true)}>
          <Text style={[styles.tabText, showAllRequests && styles.tabTextActive]}>{ui.allRequests}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.tabs}>
        {(["all", "active", "done"] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === "all" ? ui.all : t === "active" ? ui.active : ui.done}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 104 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {initialLoading && visibleRequests.length === 0 ? (
          <View style={{ gap: 10, paddingTop: 12 }}>
            {[0, 1, 2].map((item) => (
              <View key={item} style={[styles.card, { minHeight: 88 }]}>
                <View style={{ width: 58, gap: 6 }}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: palette.surfaceSoft }} />
                  <View style={{ width: 58, height: 28, borderRadius: 7, backgroundColor: palette.surfaceSoft }} />
                </View>
                <View style={{ flex: 1, gap: 9 }}>
                  <View style={{ height: 13, width: "65%", borderRadius: 6, backgroundColor: palette.surfaceSoft }} />
                  <View style={{ height: 10, width: "90%", borderRadius: 6, backgroundColor: palette.surfaceSoft }} />
                  <View style={{ height: 10, width: "42%", borderRadius: 6, backgroundColor: palette.surfaceSoft }} />
                </View>
              </View>
            ))}
          </View>
        ) : visibleRequests.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{ui.empty}</Text>
            <Text style={styles.emptySub}>{ui.emptyHint}</Text>
          </View>
        ) : (
          visibleRequests.map((req) => (
            <TouchableOpacity
              key={req.id}
              style={styles.card}
              onPress={() => {
                if (usingCachedData) {
                  Alert.alert(ui.offlineTitle, ui.offlineDetail);
                  return;
                }
                router.push({ pathname: "/request/[id]", params: { id: req.id } });
              }}
              activeOpacity={0.85}
            >
              <View style={styles.cardMedia}>
                {req.person_avatar_url
                  ? <Image source={{ uri: req.person_avatar_url }} style={styles.personAvatar} contentFit="cover" cachePolicy="memory-disk" transition={150} />
                  : <View style={styles.personAvatarFallback}><Text style={{ color: palette.brand, fontWeight: "900" }}>👤</Text></View>}
                {req.attachment_url
                  ? <Image source={{ uri: req.attachment_url }} style={styles.workPhoto} contentFit="cover" cachePolicy="memory-disk" transition={150} />
                  : <View style={styles.workPhotoFallback}><Text style={{ color: palette.muted, fontSize: 10 }}>{ui.photo}</Text></View>}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.cardType}>{req.type === "taxi" ? `🚕 ${ui.taxi}` : `🔧 ${req.type}`}</Text>
                <Text style={styles.tripCode}>{ui.tripNumber} {req.request_code || req.id.slice(0, 8).toUpperCase()}</Text>
                {!!req.pickup_text && <Text style={styles.cardDate} numberOfLines={1}>{ui.from} {req.pickup_text}</Text>}
                {!!req.dest_text && <Text style={styles.cardDate} numberOfLines={1}>{ui.to} {req.dest_text}</Text>}
                <Text style={styles.cardDate}>{new Date(req.created_at).toLocaleDateString("ar-IQ")}</Text>
                {(req.status === "cancelled" || req.cancelled_by) && <Text style={styles.cardDate}>{req.status === "cancelled" ? ui.cancelled : ui.lastCancelled}: {!req.cancelled_by ? ui.system : req.cancelled_by === req.customer_id ? ui.customer : ui.provider} · {ui.reason} {req.cancellation_reason || ui.notRecorded}</Text>}
                {req.price_estimate && (
                  <Text style={styles.cardPrice}>
                    {req.price_estimate.toLocaleString("en")} د.ع
                  </Text>
                )}
              </View>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: (STATUS_COLORS[req.status] || "#64748b") + "20" },
                ]}
              >
                <Text
                  style={[styles.statusText, { color: STATUS_COLORS[req.status] || "#64748b" }]}
                >
                  {statusLabels[req.status as keyof typeof statusLabels] || req.status}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
        {hasMore ? <TouchableOpacity disabled={loadingMore} onPress={loadMore} style={{ marginTop: 12, marginBottom: 18, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: palette.brand, alignItems: "center", opacity: loadingMore ? 0.6 : 1 }}><Text style={{ color: palette.brand, fontWeight: "900" }}>{loadingMore ? "جارٍ تحميل المزيد..." : "تحميل 20 طلباً إضافياً"}</Text></TouchableOpacity> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.pageCanvas, paddingHorizontal: 20, paddingTop: 52 },
  subtitle: { color: palette.muted, fontSize: 11, textAlign: "right", marginTop: -12, marginBottom: 14 },
  title: { fontSize: 27, fontWeight: "900", color: palette.ink, marginBottom: 20 },
  offlineNotice: { padding: 11, borderRadius: radius.md, backgroundColor: palette.goldSoft, borderWidth: 1, borderColor: palette.line, marginBottom: 14 },
  offlineNoticeText: { color: palette.ink, fontSize: 11, fontWeight: "700", textAlign: "right" },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 16 },
  tab: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: palette.surfaceSoft, borderWidth: 1, borderColor: palette.line },
  tabActive: { backgroundColor: palette.brand, borderColor: palette.brand },
  tabText: { fontSize: 12, fontWeight: "800", color: palette.muted },
  tabTextActive: { color: palette.white },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.lg, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: palette.line, gap: 10 },
  cardMedia: { width: 58, gap: 5, alignItems: "center" },
  personAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.surfaceSoft },
  personAvatarFallback: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.surfaceSoft, alignItems: "center", justifyContent: "center" },
  workPhoto: { width: 58, height: 48, borderRadius: 8, backgroundColor: palette.surfaceSoft },
  workPhotoFallback: { width: 58, height: 48, borderRadius: 8, backgroundColor: palette.surfaceSoft, alignItems: "center", justifyContent: "center" },
  tripCode: { fontSize: 10, color: palette.brand, fontWeight: "900" },
  cardType: { fontSize: 15, fontWeight: "900", color: palette.ink },
  cardDate: { fontSize: 11, color: palette.muted, marginTop: 5 },
  cardPrice: { fontSize: 14, fontWeight: "900", color: palette.brand, marginTop: 5 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.pill },
  statusText: { fontSize: 11, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingTop: 60 },
  emptyTitle: { fontSize: 17, fontWeight: "900", color: palette.ink },
  emptySub: { fontSize: 12, color: palette.muted, marginTop: 5 },
});

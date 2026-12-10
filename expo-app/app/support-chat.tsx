import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Alert, Image } from "react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius } from "@/styles/theme";
import { useLanguage } from "@/lib/language-preference";
import { getNotificationChannelId, isNotificationSoundEnabled, isNotificationVibrationEnabled, loadNotificationPreferences } from "@/lib/notification-sound";
import MamnoonChatThread from "../components/MamnoonChatThread";

export default function SupportChatScreen() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const supportUi = language === "en" ? {
    customerService: "Customer service", companyChat: "Mamnoon administration chat", supportCenter: "Support center",
    subtitle: "Ask Mamnoon's assistant about the app and services. If your issue needs personal follow-up, it will be referred to support.",
    start: "Start a conversation with a technician or driver", search: "Search by name or phone", provider: "Service provider",
    inbox: "Inbox", muted: "🔕 Muted", sound: "🔔 Sound", enable: "Enable notifications",
    all: "All", waiting: "Awaiting reply", waitingHuman: "Waiting for a support agent",
    noWaiting: "No messages awaiting a reply", noConversations: "No conversations yet",
    loadError: "Refresh the page and try again", placeholder: "Write a message to Mamnoon support...",
    welcome: "Welcome. Write your message to Mamnoon support.", assistant: "Mamnoon AI assistant",
    company: "Mamnoon Company · Verified", user: "User",
  } : language === "ku" ? {
    customerService: "ناوەندی خزمەتگوزاری کڕیار", companyChat: "گفتوگۆ لەگەڵ بەڕێوەبەرایەتی ممنون", supportCenter: "ناوەندی پشتگیری",
    subtitle: "پرسیار لە یاریدەدەری ممنون بکە دەربارەی ئەپ و خزمەتگوزارییەکان. ئەگەر پێویستی بە بەدواداچوونی تایبەت هەبوو، بۆ تیمی پشتگیری دەنێردرێت.",
    start: "دەستپێکردنی گفتوگۆ لەگەڵ تەکنیکار یان شۆفێر", search: "گەڕان بە ناو یان ژمارەی تەلەفۆن", provider: "دابینکەری خزمەتگوزاری",
    inbox: "سندوقی هاتوو", muted: "🔕 بێدەنگ", sound: "🔔 دەنگ", enable: "چالاککردنی ئاگادارکردنەوە",
    all: "هەموو", waiting: "چاوەڕوانی وەڵام", waitingHuman: "چاوەڕوانی کارمەندی پشتگیری",
    noWaiting: "هیچ پەیامێک چاوەڕوانی وەڵام نییە", noConversations: "هێشتا هیچ گفتوگۆیەک نییە",
    loadError: "پەڕەکە نوێ بکەرەوە و دووبارە هەوڵ بدەرەوە", placeholder: "پەیامێک بۆ تیمی پشتگیری ممنون بنووسە...",
    welcome: "بەخێربێیت، پەیامەکەت بۆ تیمی پشتگیری ممنون بنووسە.", assistant: "یاریدەدەری زیرەکی ممنون",
    company: "کۆمپانیای ممنون · پشتڕاستکراوە", user: "بەکارهێنەر",
  } : {
    customerService: "مركز خدمة العملاء", companyChat: "محادثة إدارة ممنون", supportCenter: "مركز الدعم",
    subtitle: "اسأل مساعد ممنون الذكي عن التطبيق والخدمات. وإذا احتاج موضوعك متابعة خاصة، يحوّلك إلى فريق الدعم.",
    start: "ابدأ محادثة مع فني أو سائق", search: "ابحث بالاسم أو الهاتف", provider: "مقدم خدمة",
    inbox: "صندوق الوارد", muted: "🔕 مكتوم", sound: "🔔 الصوت", enable: "تفعيل التنبيهات",
    all: "الكل", waiting: "بانتظار الرد", waitingHuman: "بانتظار تدخل موظف الدعم",
    noWaiting: "ماكو رسائل تنتظر الرد", noConversations: "لا توجد محادثات بعد",
    loadError: "حدّث الصفحة وحاول مرة ثانية", placeholder: "اكتب رسالتك لفريق ممنون...",
    welcome: "أهلاً بك، اكتب رسالتك لفريق دعم ممنون.", assistant: "مساعد ممنون الذكي",
    company: "شركة ممنون · موثّقة", user: "المستخدم",
  };
  const { requestId } = useLocalSearchParams<{ requestId?: string }>();
  const [staff, setStaff] = useState(false);
  const [customerServiceOnly, setCustomerServiceOnly] = useState(false);
  const [conversations, setConversations] = useState<any[]>([]);
  const [providerTargets, setProviderTargets] = useState<any[]>([]);
  const [providerSearch, setProviderSearch] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const [muted, setMuted] = useState(false);
  const notifiedHandoffsRef = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync("mamnoon-support-muted")
      .then((value) => { if (active) setMuted(value === "1"); })
      .catch(() => {});
    void loadNotificationPreferences().catch(() => {});
    return () => { active = false; };
  }, []);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    const { data: staffCheck } = await (supabase as any).rpc("has_chat_moderation_access", { p_user_id: user.id });
    const { data: staffRoles } = await (supabase as any).rpc("get_staff_roles", { p_user_id: user.id });
    const { data: assignment } = await (supabase as any).from("staff_assignments").select("rank").eq("user_id", user.id).eq("active", true).maybeSingle();
    const privilegedChatRoles = ["super_admin","admin","support","moderator"];
    const isGeneralManager = assignment?.rank === "general_manager";
    const privilegedChatAccess = isGeneralManager || (staffRoles ?? []).some((r: string) => privilegedChatRoles.includes(r));
    const restrictedSupport = (staffRoles ?? []).includes("customer_service") && !privilegedChatAccess;
    setStaff(staffCheck === true || isGeneralManager);
    setCustomerServiceOnly(restrictedSupport);
    if (staffCheck || isGeneralManager) {
      const [drivers, workers] = restrictedSupport ? [{ data: [] }, { data: [] }] : await Promise.all([
        (supabase as any).from("driver_profiles").select("user_id, profiles!inner(full_name, phone)").limit(300),
        (supabase as any).from("worker_profiles").select("user_id, profiles!inner(full_name, phone)").limit(300),
      ]);
      const targetMap = new Map<string, any>();
      for (const row of [...(drivers.data ?? []), ...(workers.data ?? [])]) {
        const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
        if (profile) targetMap.set(row.user_id, { id: row.user_id, ...profile });
      }
      setProviderTargets(Array.from(targetMap.values()));
      const { data, error } = await (supabase as any).from("support_conversations").select("*").order("updated_at", { ascending: false });
      if (error) throw error;
      const ids: string[] = Array.from(new Set<string>((data ?? []).map((c: any) => String(c.user_id))));
      const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,full_name,phone,avatar_url").in("id", ids) : { data: [] };
      const map = new Map((profiles ?? []).map((p: any) => [p.id, p]));
      const conversationIds = (data ?? []).map((c: any) => c.id);
      const { data: latestMessages } = conversationIds.length ? await (supabase as any).from("support_messages").select("id,conversation_id,sender_id,body,created_at,is_ai").in("conversation_id", conversationIds).order("created_at", { ascending: false }) : { data: [] };
      const latestByConversation = new Map<string, any>();
      for (const message of latestMessages ?? []) if (!latestByConversation.has(message.conversation_id)) latestByConversation.set(message.conversation_id, message);
      const rows = (data ?? []).map((c: any) => { const lastMessage = latestByConversation.get(c.id); return { ...c, profile: map.get(c.user_id), lastMessage, unanswered: c.ai_status === "waiting_human" || (!!lastMessage && lastMessage.sender_id === c.user_id && !lastMessage.is_ai) }; })
        .sort((a: any, b: any) => new Date(b.lastMessage?.created_at ?? b.updated_at).getTime() - new Date(a.lastMessage?.created_at ?? a.updated_at).getTime());
      setConversations(rows);
      if (selected) setSelected(rows.find((c: any) => c.id === selected.id) ?? null);
    } else {
      const initial = await (supabase as any).from("support_conversations").select("*").eq("user_id", user.id).eq("status", "open").limit(1).maybeSingle();
      let data = initial.data;
      if (initial.error) throw initial.error;
      if (!data) {
        const created = await (supabase as any).from("support_conversations").insert({ user_id: user.id, created_by: user.id }).select("*").single();
        if (created.error) {
          const retry = await (supabase as any).from("support_conversations").select("*").eq("user_id", user.id).eq("status", "open").maybeSingle();
          if (retry.error || !retry.data) throw created.error;
          data = retry.data;
        } else data = created.data;
      }
      if (requestId && typeof requestId === "string" && data?.id) {
        const { error: linkError } = await (supabase as any).from("support_conversation_requests")
          .insert({ conversation_id: data.id, request_id: requestId, linked_by: user.id });
        if (linkError && linkError.code !== "23505") {
          console.warn("[support request link] failed:", linkError.message);
        }
      }
      setConversations([data]);
      setSelected(data);
    }
  }, [user?.id, selected?.id, requestId]);

  const loadMessages = useCallback(async (id: string) => {
    const { data, error } = await (supabase as any).from("support_messages").select("*").eq("conversation_id", id).order("created_at", { ascending: true });
    if (error) throw error;
    setMessages(data ?? []);
    await (supabase as any).from("support_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", id).neq("sender_id", user?.id).is("read_at", null);
  }, [user?.id]);

  useEffect(() => {
    let alive = true;
    loadConversations().catch((e: any) => { setLoadError(e.message ?? "تعذر تحميل المحادثات"); Alert.alert("ممنون", e.message ?? "تعذر تحميل المحادثات"); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadConversations]);

  useEffect(() => {
    if (!selected?.id) return;
    loadMessages(selected.id).catch((e: any) => { setLoadError(e.message ?? "تعذر تحميل الرسائل"); Alert.alert("ممنون", e.message ?? "تعذر تحميل الرسائل"); });
  }, [selected?.id, loadMessages]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel("support-mobile-inbox-" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, (payload: any) => {
        const incoming = payload.new.is_ai === true ? !staff : payload.new.sender_id !== user.id;
        if (payload.new.conversation_id === selected?.id) {
          setMessages((old) => old.some((m) => m.id === payload.new.id) ? old : [...old, payload.new]);
          if (incoming && payload.new.is_ai !== true) {
            void (supabase as any).from("support_messages").update({ read_at: new Date().toISOString() }).eq("id", payload.new.id);
          }
        }
        if (incoming && !muted) {
          void Notifications.scheduleNotificationAsync({
            content: {
              title: "رسالة جديدة في ممنون",
              body: String(payload.new.body ?? "وصلتك رسالة جديدة").slice(0, 120),
              sound: isNotificationSoundEnabled() ? "default" : false,
              vibrate: isNotificationVibrationEnabled() ? [0, 250, 150, 250] : [],
            },
            trigger: { channelId: getNotificationChannelId() },
          }).catch(() => {});
        }
        if (staff) void loadConversations().catch(() => {});
      })
      .subscribe();
    const handoffChannel = supabase.channel("support-mobile-handoff-" + user.id)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "support_conversations" }, (payload: any) => {
        const conversationId = String(payload.new?.id ?? "");
        if (staff && payload.new?.ai_status === "waiting_human" && conversationId && !notifiedHandoffsRef.current.has(conversationId)) {
          notifiedHandoffsRef.current.add(conversationId);
          if (!muted) void Notifications.scheduleNotificationAsync({
            content: { title: "ممنون — تحتاج متابعة", body: "وصلت محادثة جديدة تحتاج تدخل موظف الدعم", sound: isNotificationSoundEnabled() ? "default" : false, vibrate: isNotificationVibrationEnabled() ? [0, 250, 150, 250] : [] },
            trigger: { channelId: getNotificationChannelId() },
          }).catch(() => {});
        }
        if (staff) void loadConversations().catch(() => {});
      }).subscribe();
    return () => { supabase.removeChannel(channel); supabase.removeChannel(handoffChannel); };
  }, [user?.id, selected?.id, staff, muted, loadConversations]);

  async function enableNotifications() {
    try {
      await loadNotificationPreferences();
      const current = await Notifications.getPermissionsAsync();
      const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
      if (!permission.granted) Alert.alert("الإشعارات", "فعّل إذن الإشعارات من إعدادات الجهاز حتى توصلك تنبيهات الرسائل.");
      else Alert.alert("ممنون", "تم تفعيل إذن إشعارات الرسائل.");
    } catch {
      Alert.alert("الإشعارات", "تعذر تفعيل التنبيهات حالياً. تحقق من إعدادات الجهاز وحاول مرة ثانية.");
    }
  }

  async function startConversation(targetId: string) {
    if (!user?.id || !staff || customerServiceOnly) return;
    const existing = await (supabase as any).from("support_conversations").select("*").eq("user_id", targetId).eq("status", "open").maybeSingle();
    let conversation = existing.data;
    if (!conversation) {
      const created = await (supabase as any).from("support_conversations").insert({ user_id: targetId, created_by: user.id }).select("*").single();
      if (created.error) { Alert.alert("ممنون", created.error.message); return; }
      conversation = created.data;
    }
    const target = providerTargets.find((p) => p.id === targetId);
    setSelected({ ...conversation, profile: target });
    await loadMessages(conversation.id);
    await loadConversations();
  }

  async function send() {
    if (!draft.trim() || !selected?.id || !user?.id || sending) return;
    const body = draft.trim();
    setSending(true);
    setDraft("");
    const { data: sentMessage, error } = await (supabase as any).from("support_messages").insert({ conversation_id: selected.id, sender_id: user.id, body }).select("*").single();
    setSending(false);
    if (error) { setDraft(body); Alert.alert("تعذر الإرسال", error.message); }
    else if (sentMessage) {
      setMessages((current) => current.some((m) => m.id === sentMessage.id) ? current : [...current, sentMessage]);
      if (!staff) {
        void supabase.functions.invoke("support-ai-reply-provider", { body: { message_id: sentMessage.id } })
          .then(({ error: aiError }) => {
            if (aiError) console.warn("Provider support AI reply unavailable; staff can answer from inbox.", aiError.message);
          })
          .catch((aiError) => console.warn("Provider support AI request failed.", aiError));
      }
    }
  }

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  return <View style={styles.container}>
    <Text style={styles.title}>{staff ? (customerServiceOnly ? supportUi.customerService : supportUi.inbox) : supportUi.supportCenter}</Text>
    {!staff && <Text style={styles.subtitle}>{supportUi.subtitle}</Text>}
    {!!selected?.subject && <Text style={{ color: palette.muted, fontSize: 11, textAlign: "right", marginBottom: 8 }}>{selected.subject}</Text>}
    {staff && !customerServiceOnly && <View style={styles.startBox}>
      <Text style={styles.startTitle}>{supportUi.start}</Text>
      <TextInput value={providerSearch} onChangeText={setProviderSearch} placeholder={supportUi.search} style={styles.searchInput} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {providerTargets.filter((p) => !providerSearch.trim() || String(p.full_name ?? "").includes(providerSearch.trim()) || String(p.phone ?? "").includes(providerSearch.trim())).slice(0, 8).map((p) => <TouchableOpacity key={p.id} onPress={() => void startConversation(p.id)} style={styles.person}><Text style={styles.personName}>{p.full_name || supportUi.provider}</Text><Text style={styles.personPhone}>{p.phone || ""}</Text></TouchableOpacity>)}
      </ScrollView>
    </View>}
    {staff && <View style={styles.inbox}><View style={styles.inboxTop}><Text style={styles.inboxTitle}>{supportUi.inbox}</Text><View style={styles.actions}><TouchableOpacity onPress={() => { const next = !muted; setMuted(next); void SecureStore.setItemAsync("mamnoon-support-muted", next ? "1" : "0").catch(() => {}); }} style={styles.action}><Text style={styles.actionText}>{muted ? supportUi.muted : supportUi.sound}</Text></TouchableOpacity><TouchableOpacity onPress={() => void enableNotifications()} style={styles.action}><Text style={styles.actionText}>{supportUi.enable}</Text></TouchableOpacity></View></View><View style={styles.filters}><TouchableOpacity onPress={() => setUnansweredOnly(false)} style={[styles.filter, !unansweredOnly && styles.filterActive]}><Text style={[styles.filterText, !unansweredOnly && styles.filterTextActive]}>{supportUi.all}</Text></TouchableOpacity><TouchableOpacity onPress={() => setUnansweredOnly(true)} style={[styles.filter, unansweredOnly && styles.filterActive]}><Text style={[styles.filterText, unansweredOnly && styles.filterTextActive]}>{supportUi.waiting}</Text></TouchableOpacity></View><ScrollView style={styles.list} nestedScrollEnabled>{conversations.filter((c) => !unansweredOnly || c.unanswered).map((c) => <TouchableOpacity key={c.id} onPress={() => setSelected(c)} style={[styles.personRow, selected?.id === c.id && styles.personActive]}>{c.profile?.avatar_url ? <Image source={{ uri: c.profile.avatar_url }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.avatarLetter}>{String(c.profile?.full_name || "م").slice(0,1)}</Text></View>}<View style={styles.personInfo}><View style={styles.personLine}><Text style={styles.personName}>{c.profile?.full_name || supportUi.user}</Text>{c.unanswered && <View style={styles.unansweredDot} />}</View><Text style={styles.personPhone}>{c.profile?.phone || "—"}</Text><Text numberOfLines={1} style={styles.preview}>{c.lastMessage?.body || c.subject || supportUi.noConversations}</Text>{c.ai_status === "waiting_human" && <Text style={styles.preview}>{supportUi.waitingHuman}</Text>}</View><Text style={styles.personTime}>{c.lastMessage?.created_at ? new Date(c.lastMessage.created_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"}) : ""}</Text></TouchableOpacity>)}{conversations.filter((c) => !unansweredOnly || c.unanswered).length === 0 && <Text style={styles.empty}>{unansweredOnly ? "ماكو رسائل تنتظر الرد" : "لا توجد محادثات بعد"}</Text>}</ScrollView></View>}
    {!!loadError && <Text style={styles.loadError}>{loadError} — {supportUi.loadError}</Text>}
    <MamnoonChatThread
      messages={messages.map((m) => {
        const isCompanyMessage = m.is_ai === true || (staff ? m.sender_id === user?.id : m.sender_id !== user?.id);
        return {
          id: m.id,
          senderId: isCompanyMessage ? (user?.id ?? "mamnoon-company") : `customer:${m.sender_id}`,
          body: m.body,
          createdAt: m.created_at,
          isBot: m.is_ai === true,
          senderLabel: m.is_ai === true ? supportUi.assistant : isCompanyMessage ? supportUi.company : supportUi.user,
        };
      })}
      currentUserId={user?.id ?? ""}
      draft={draft}
      onDraftChange={setDraft}
      onSend={() => void send()}
      busy={sending}
      placeholder="اسأل مساعد ممنون أو اكتب لفريق الدعم..."
      emptyText="أهلاً بك في مركز دعم ممنون. اكتب سؤالك وسأساعدك."
      showQuickReplies={false}
    />
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.pageCanvas, paddingTop: 52, paddingHorizontal: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 23, fontWeight: "900", color: palette.ink, marginBottom: 6, textAlign: "right" },
  subtitle: { fontSize: 13, lineHeight: 21, color: palette.muted, textAlign: "right", marginBottom: 12 },
  inbox: { backgroundColor: palette.surface, borderRadius: radius.lg, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: palette.line, maxHeight: 310 },
  inboxTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  inboxTitle: { color: palette.ink, fontWeight: "900", fontSize: 15 },
  actions: { flexDirection: "row", gap: 5 },
  action: { borderWidth: 1, borderColor: palette.line, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 6 },
  actionText: { color: palette.ink, fontSize: 10, fontWeight: "800" },
  filters: { flexDirection: "row", gap: 6, marginBottom: 8 },
  filter: { flex: 1, borderRadius: 9, padding: 8, backgroundColor: palette.canvas, alignItems: "center" },
  filterActive: { backgroundColor: palette.brand },
  filterText: { color: palette.muted, fontSize: 11, fontWeight: "800" },
  filterTextActive: { color: palette.white },
  personRow: { flexDirection: "row", alignItems: "center", gap: 9, padding: 9, borderRadius: 12, borderWidth: 1, borderColor: palette.line, marginBottom: 6, backgroundColor: palette.canvas },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.goldSoft },
  avatarFallback: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.goldSoft, alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: palette.brandDeep, fontWeight: "900", fontSize: 17 },
  personInfo: { flex: 1, minWidth: 0 },
  personLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  unansweredDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#16A34A" },
  preview: { color: palette.muted, fontSize: 10, textAlign: "right", marginTop: 2 },
  personTime: { color: palette.muted, fontSize: 9 },
  startBox: { backgroundColor: palette.surface, borderRadius: radius.lg, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: palette.line },
  startTitle: { fontSize: 13, fontWeight: "900", color: palette.ink, textAlign: "right", marginBottom: 8 },
  searchInput: { backgroundColor: palette.canvas, borderRadius: radius.md, padding: 12, textAlign: "right", marginBottom: 8, color: palette.ink },
  list: { maxHeight: 76, marginBottom: 10 },
  person: { backgroundColor: palette.surface, borderRadius: radius.md, padding: 10, marginRight: 8, minWidth: 130, borderWidth: 1, borderColor: palette.line },
  personActive: { borderColor: palette.gold, backgroundColor: palette.goldSoft },
  personName: { fontWeight: "900", color: palette.ink, textAlign: "right" },
  personPhone: { fontSize: 11, color: palette.muted, textAlign: "right" },
  messages: { flex: 1, backgroundColor: palette.surface, borderRadius: radius.lg, paddingHorizontal: 10, borderWidth: 1, borderColor: palette.line },
  empty: { color: palette.muted, textAlign: "center", marginTop: 40 },
  loadError: { color: palette.danger, backgroundColor: palette.dangerSoft, padding: 10, borderRadius: 10, marginBottom: 8, textAlign: "right", fontSize: 12 },
  bubble: { padding: 12, borderRadius: radius.lg, maxWidth: "86%" },
  customer: { alignSelf: "flex-start", backgroundColor: palette.brand, borderWidth: 1, borderColor: palette.brand },
  company: { alignSelf: "flex-end", backgroundColor: palette.goldSoft, borderWidth: 1, borderColor: palette.gold, shadowColor: palette.gold, shadowOpacity: 0.14, shadowRadius: 5, elevation: 2 },
  customerText: { color: palette.white, fontSize: 14, textAlign: "right" },
  companyText: { color: palette.ink, fontSize: 14, textAlign: "right", fontWeight: "600" },
  officialRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 5, marginBottom: 7 },
  officialMark: { color: palette.brandDeep, backgroundColor: palette.gold, overflow: "hidden", borderRadius: 10, width: 16, height: 16, textAlign: "center", fontSize: 11, fontWeight: "900" },
  officialLabel: { color: palette.gold, fontSize: 10, fontWeight: "900" },
  time: { color: "rgba(255,255,255,0.72)", fontSize: 9, marginTop: 5, textAlign: "right" },
  companyTime: { color: palette.muted, fontSize: 9, marginTop: 5, textAlign: "right" },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  input: { flex: 1, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: radius.pill, padding: 13, maxHeight: 100, textAlign: "right", color: palette.ink },
  send: { backgroundColor: palette.brand, borderRadius: radius.pill, paddingHorizontal: 17, paddingVertical: 14 },
  sendText: { color: palette.white, fontWeight: "900" },
});

import { useCallback, useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius } from "@/styles/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { loadNotificationSoundPreference, setNotificationSoundPreference } from "@/lib/notification-sound";
import { callMamnoonPhone } from "@/lib/contact-actions";
import MamnoonChatThread from "../../../components/MamnoonChatThread";
import { useLanguage } from "@/lib/language-preference";

type ChatMessage = {
  id: string;
  chat_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  read_at?: string | null;
};

const QUICK_REPLIES_CUSTOMER = ["وصلت!", "كم دقيقة وتوصل؟", "أين موقعك؟", "أنا بالموقع المحدد", "شكراً جزيلاً", "هل أنت قريب؟", "اتصل بي لو سمحت", "سأنتظرك", "الموقع واضح بالخريطة", "تمام، بانتظارك"];
const QUICK_REPLIES_PROVIDER = ["أنا بالطريق إليك", "وصلت للموقع", "بانتظار صعودك", "دقيقة واحدة", "اتصل بي لو سمحت", "موقعي ظاهر بالخريطة", "أنا قريب منك", "هل تحتاج مساعدة؟", "تم الإنجاز", "شكراً لاختيارك ممنون"];

export default function RequestChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { language } = useLanguage();
  const ui = language === "en" ? { unavailable: "Chat unavailable", unavailableHint: "Chat starts after the request is accepted and closes when the request is completed.", back: "Back", user: "User", tripChat: "Trip chat", serviceChat: "Service chat", request: "Request", vehicle: "Vehicle", registeredVehicle: "Registered vehicle", plate: "Plate", call: "Call", callOther: "Call the other party", you: "You", driver: "Driver", customer: "Customer" } : language === "ku" ? { unavailable: "گفتوگۆ بەردەست نییە", unavailableHint: "گفتوگۆ دوای پەسەندکردنی داواکاری دەست پێ دەکات و لە کاتی تەواوبوونی دادەخرێت.", back: "گەڕانەوە", user: "بەکارهێنەر", tripChat: "گفتوگۆی گەشت", serviceChat: "گفتوگۆی خزمەتگوزاری", request: "داواکاری", vehicle: "ئۆتۆمبێل", registeredVehicle: "ئۆتۆمبێلی تۆمارکراو", plate: "ژمارەی تابلۆ", call: "پەیوەندی", callOther: "پەیوەندی بە لایەنی بەرامبەر", you: "تۆ", driver: "شۆفێر", customer: "کڕیار" } : { unavailable: "المحادثة غير متاحة", unavailableHint: "تبدأ المحادثة بعد قبول الطلب وتُغلق عند انتهاء الطلب.", back: "رجوع", user: "المستخدم", tripChat: "محادثة الرحلة", serviceChat: "محادثة الخدمة", request: "رقم الطلب", vehicle: "المركبة", registeredVehicle: "مركبة مسجلة", plate: "اللوحة", call: "اتصال", callOther: "اتصال هاتفي بالطرف الآخر", you: "أنت", driver: "السائق", customer: "الزبون" };
  const insets = useSafeAreaInsets();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [chatId, setChatId] = useState<string | null>(null);
  const [request, setRequest] = useState<any>(null);
  const [otherProfile, setOtherProfile] = useState<any>(null);
  const [vehicleDetails, setVehicleDetails] = useState<any>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const isCustomer = request?.customer_id === user?.id;
  const quickReplies = language === "en" ? (isCustomer ? ["I arrived!", "How many minutes?", "Where are you?", "I am at the pickup point", "Thank you!", "Are you nearby?", "Please call me", "I will wait", "The map location is clear", "See you soon"] : ["I am on my way", "I have arrived", "Waiting for you", "One minute", "Please call me", "My location is on the map", "I am nearby", "Need any help?", "Completed", "Thank you for choosing Mamnoon"]) : language === "ku" ? (isCustomer ? ["گەیشتم!", "چەند خولەک و دێیت؟", "لە کوێیت؟", "لە شوێنی دیاریکراوم", "زۆر سوپاس", "نزیکیت؟", "تکایە پەیوەندیم پێوە بکە", "چاوەڕێت دەبم", "شوێنەکە لە نەخشەدا ڕوونە", "باشە، چاوەڕێتم"] : ["لە ڕێگام بۆ لات", "گەیشتمە شوێن", "چاوەڕێی سواربوونتم", "یەک خولەک", "تکایە پەیوەندیم پێوە بکە", "شوێنم لە نەخشەدا دیارە", "نزیکتم", "یارمەتییەکت دەوێت؟", "تەواو بوو", "سوپاس بۆ هەڵبژاردنی ممنون"]) : (isCustomer ? QUICK_REPLIES_CUSTOMER : QUICK_REPLIES_PROVIDER);

  useEffect(() => { void loadNotificationSoundPreference().then(setSoundEnabled); }, []);

  const loadMessages = useCallback(async (currentChatId: string) => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from("messages")
      .select("id, chat_id, sender_id, content, created_at, read_at")
      .eq("chat_id", currentChatId)
      .order("created_at", { ascending: true });
    if (error) return;

    const hasUnreadIncoming = (data ?? []).some((message) => message.sender_id !== user.id && !message.read_at);
    let markedReadAt: string | null = null;
    if (hasUnreadIncoming) {
      const readAt = new Date().toISOString();
      const { error: readError } = await supabase
        .from("messages")
        .update({ read_at: readAt })
        .eq("chat_id", currentChatId)
        .neq("sender_id", user.id)
        .is("read_at", null);
      if (!readError) markedReadAt = readAt;
      else console.warn("[chat] could not mark incoming messages read:", readError.message);
    }

    setMessages((data ?? []).map((message) => ({
      ...message,
      read_at: message.read_at ?? (markedReadAt && message.sender_id !== user.id ? markedReadAt : null),
    })) as ChatMessage[]);
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const { data: req, error: requestError } = await supabase
        .from("service_requests")
        .select("id, customer_id, provider_id, status, type")
        .eq("id", id)
        .maybeSingle();
      if (!active) return;
      if (requestError || !req || !user || ![req.customer_id, req.provider_id].includes(user.id)) {
        setLoading(false);
        return;
      }
      const { data: requestCodeRow } = await (supabase as any).from("service_requests").select("request_code").eq("id", id).maybeSingle();
      setRequest({ ...req, request_code: (requestCodeRow as any)?.request_code ?? null });
      if (["completed", "cancelled"].includes(req.status)) {
        setLoading(false);
        return;
      }
      const otherId = req.customer_id === user.id ? req.provider_id : req.customer_id;
      if (otherId) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, avatar_url, phone")
          .eq("id", otherId)
          .maybeSingle();
        if (active) setOtherProfile(profile ?? null);
      }
      if (req.type === "taxi" && req.customer_id === user.id && req.provider_id) {
        const { data: vehicle } = await (supabase as any)
          .from("provider_vehicle_public")
          .select("vehicle_make, vehicle_model, vehicle_year, vehicle_color, vehicle_plate")
          .eq("provider_id", req.provider_id)
          .maybeSingle();
        if (active) setVehicleDetails(vehicle ?? null);
      }
      const { data: chat } = await supabase
        .from("chats")
        .select("id")
        .eq("request_id", id)
        .maybeSingle();
      if (!active) return;
      if (chat?.id) {
        setChatId(chat.id);
        await loadMessages(chat.id);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [id, user?.id, loadMessages]);

  useEffect(() => {
    if (!chatId) return;
    const channel = supabase
      .channel(`request-chat-fullscreen-${chatId}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `chat_id=eq.${chatId}`,
      }, () => { void loadMessages(chatId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [chatId, loadMessages]);

  async function sendMessage(value?: string) {
    const content = (value ?? draft).trim();
    if (!content || !chatId || !user || sending) return;
    setSending(true);
    setDraft("");
    const { error } = await supabase.from("messages").insert({
      chat_id: chatId,
      sender_id: user.id,
      content,
    });
    if (error) setDraft(content);
    else await loadMessages(chatId);
    setSending(false);
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={palette.brand} size="large" /></View>;
  }

  if (!request || !chatId || ["completed", "cancelled"].includes(request.status)) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>{ui.unavailable}</Text>
        <Text style={styles.emptyText}>{ui.unavailableHint}</Text>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}><Text style={styles.backText}>{ui.back}</Text></TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "android" ? 0 : insets.top}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerAction}>
          <Text style={styles.headerActionText}>رجوع</Text>
        </TouchableOpacity>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            {otherProfile?.avatar_url
              ? <Image source={{ uri: otherProfile.avatar_url }} style={styles.avatarImage} onError={() => setOtherProfile((p: any) => p ? { ...p, avatar_url: null } : p)} />
              : <Text style={styles.avatarFallback}>{(otherProfile?.full_name || "؟").charAt(0)}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{otherProfile?.full_name || ui.user}</Text>
            <Text style={styles.subtitle}>{request.type === "taxi" ? ui.tripChat : ui.serviceChat} · {ui.request} {request.request_code || request.id.slice(0, 8).toUpperCase()}</Text>
            {request.type === "taxi" && user?.id === request.customer_id && vehicleDetails && (
              <Text style={styles.vehicleSubtitle} numberOfLines={2}>
                {ui.vehicle}: {[vehicleDetails.vehicle_make, vehicleDetails.vehicle_model, vehicleDetails.vehicle_year].filter(Boolean).join(" ") || ui.registeredVehicle}{vehicleDetails.vehicle_color ? ` · ${vehicleDetails.vehicle_color}` : ""}{vehicleDetails.vehicle_plate ? ` · ${ui.plate} ${vehicleDetails.vehicle_plate}` : ""}
              </Text>
            )}
          </View>
        </View>
        {otherProfile?.phone ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={ui.callOther} style={styles.callButton} onPress={() => callMamnoonPhone(otherProfile.phone!)}>
            <Text style={styles.callText}>📞 {ui.call}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={styles.soundButton}
          onPress={() => {
            const next = !soundEnabled;
            setSoundEnabled(next);
            void setNotificationSoundPreference(next);
          }}
        >
          <Text style={styles.soundText}>{soundEnabled ? "🔊" : "🔇"}</Text>
        </TouchableOpacity>
      </View>

      <MamnoonChatThread
        messages={messages.map(message => ({
          id: message.id,
          senderId: message.sender_id,
          body: message.content,
          createdAt: message.created_at,
          senderLabel: message.sender_id === user?.id ? ui.you : (otherProfile?.full_name || (request.type === "taxi" ? ui.driver : ui.customer)),
        }))}
        currentUserId={user?.id ?? ""}
        draft={draft}
        onDraftChange={setDraft}
        onSend={sendMessage}
        busy={sending}
        quickReplies={quickReplies}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.pageCanvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: palette.pageCanvas, gap: 12 },
  emptyTitle: { color: palette.ink, fontSize: 18, fontWeight: "900" },
  emptyText: { color: palette.muted, fontSize: 13, textAlign: "center" },
  backButton: { backgroundColor: palette.brand, paddingHorizontal: 24, paddingVertical: 12, borderRadius: radius.md, marginTop: 8 },
  backText: { color: palette.white, fontWeight: "900" },
  header: { minHeight: 76, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: palette.line, flexDirection: "row", alignItems: "center", gap: 10 },
  headerAction: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: radius.md, backgroundColor: palette.surfaceSoft },
  headerActionText: { color: palette.ink, fontWeight: "900", fontSize: 12 },
  profile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: { width: 42, height: 42, borderRadius: 15, overflow: "hidden", backgroundColor: palette.brandSoft, alignItems: "center", justifyContent: "center" },
  avatarImage: { width: "100%", height: "100%" },
  avatarFallback: { color: palette.brand, fontWeight: "900", fontSize: 17 },
  name: { color: palette.ink, fontWeight: "900", fontSize: 14, textAlign: "right" },
  subtitle: { color: palette.muted, fontSize: 10, marginTop: 3, textAlign: "right" },
  callButton: { minHeight: 44, minWidth: 92, backgroundColor: "#168653", paddingHorizontal: 13, paddingVertical: 10, borderRadius: 13, alignItems: "center", justifyContent: "center", elevation: 2 },
  callText: { color: "#FFFFFF", fontWeight: "900", fontSize: 13 },
  vehicleSubtitle: { color: palette.brand, fontSize: 10, fontWeight: "800", marginTop: 3, textAlign: "right" },
  soundButton: { width: 40, height: 40, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, alignItems: "center", justifyContent: "center", backgroundColor: palette.surface },
  soundText: { fontSize: 17 },
  messages: { flex: 1 },
  messagesContent: { padding: 16, gap: 10, flexGrow: 1, justifyContent: "flex-end" },
  emptyMessages: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 40 },
  bubble: { maxWidth: "84%", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, gap: 5 },
  mine: { alignSelf: "flex-start", backgroundColor: palette.brand },
  theirs: { alignSelf: "flex-end", backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  messageText: { color: palette.ink, fontSize: 14, textAlign: "right", lineHeight: 21 },
  mineText: { color: palette.white },
  time: { color: palette.muted, fontSize: 9, textAlign: "left" },
  mineTime: { color: "rgba(255,255,255,0.72)" },
  quickReplies: { paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
  quickReply: { borderRadius: 18, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface, paddingHorizontal: 12, paddingVertical: 8 },
  quickReplyText: { color: palette.ink, fontSize: 11, fontWeight: "800" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 9, paddingBottom: 12, borderTopWidth: 1, borderTopColor: palette.line, backgroundColor: palette.surface },
  input: { flex: 1, minHeight: 44, maxHeight: 110, borderWidth: 1, borderColor: palette.line, borderRadius: radius.lg, backgroundColor: palette.canvas, paddingHorizontal: 13, paddingVertical: 10, color: palette.ink, fontSize: 14 },
  sendButton: { minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 17, borderRadius: radius.lg, backgroundColor: palette.brand },
  sendText: { color: palette.white, fontWeight: "900", fontSize: 13 },
});

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Animated,
  Easing,
  FlatList,
  type FlatList as FlatListType,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { palette, radius, space } from "@/styles/theme";
import { useLanguage } from "@/lib/language-preference";

const QUICK_REPLY_COLORS = [
  { backgroundColor: "#E7F0FF", borderColor: "#9CC2FF" },
  { backgroundColor: "#E5F8F0", borderColor: "#8BD9B7" },
  { backgroundColor: "#FFF2D9", borderColor: "#F4CB78" },
  { backgroundColor: "#F4EAFE", borderColor: "#C8A7F0" },
  { backgroundColor: "#FFE9EC", borderColor: "#F2A6B2" },
  { backgroundColor: "#E3F7FA", borderColor: "#8ED6E2" },
];

export type MamnoonThreadMessage = {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  isBot?: boolean;
  senderLabel?: string;
  status?: "sent" | "delivered" | "read";
  replyPreview?: string | null;
};

type Props = {
  messages: MamnoonThreadMessage[];
  currentUserId: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: (value?: string) => void;
  busy?: boolean;
  placeholder?: string;
  emptyText?: string;
  quickReplies?: string[];
  showQuickReplies?: boolean;
  footer?: ReactNode;
  onMessageLongPress?: (message: MamnoonThreadMessage) => void;
  readOnly?: boolean;
};

function dayKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(value: string, language: "ar" | "ku" | "en") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(value) === dayKey(today.toISOString())) return language === "en" ? "Today" : language === "ku" ? "ئەمڕۆ" : "اليوم";
  if (dayKey(value) === dayKey(yesterday.toISOString())) return language === "en" ? "Yesterday" : language === "ku" ? "دوێنێ" : "أمس";
  return date.toLocaleDateString(language === "en" ? "en-US" : language === "ku" ? "ckb-IQ" : "ar-IQ", { weekday: "long", day: "numeric", month: "long" });
}

function timeLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("ar-IQ", { hour: "2-digit", minute: "2-digit" });
}

function StatusMark({ status }: { status?: MamnoonThreadMessage["status"] }) {
  if (!status) return null;
  const mark = status === "read" ? "✓✓" : status === "delivered" ? "✓✓" : "✓";
  return (
    <Text style={[styles.status, status === "read" && styles.statusRead]}>
      {mark}
    </Text>
  );
}

export default function MamnoonChatThread({
  messages,
  currentUserId,
  draft,
  onDraftChange,
  onSend,
  busy = false,
  placeholder = "اكتب رسالة...",
  emptyText = "ابدأ المحادثة 👋",
  quickReplies = [],
  showQuickReplies = true,
  footer,
  onMessageLongPress,
  readOnly = false,
}: Props) {
  const { language } = useLanguage();
  const insets = useSafeAreaInsets();
  const shortcutPulse = useRef(new Animated.Value(1)).current;
  const effectivePlaceholder = placeholder ?? (language === "en" ? "Write a message..." : language === "ku" ? "نامەیەک بنووسە..." : "اكتب رسالة...");
  const effectiveEmptyText = emptyText ?? (language === "en" ? "Start the conversation 👋" : language === "ku" ? "گفتوگۆ دەست پێ بکە 👋" : "ابدأ المحادثة 👋");
  const listRef = useRef<FlatListType<{ message: MamnoonThreadMessage; showDay: boolean }>>(null);
  const groupedMessages = useMemo(() => {
    let previousDay = "";
    return messages.map((message) => {
      const key = dayKey(message.createdAt);
      const showDay = key !== previousDay;
      previousDay = key;
      return { message, showDay };
    });
  }, [messages]);

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(shortcutPulse, { toValue: 1.035, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(shortcutPulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [shortcutPulse]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [messages.length]);

  return (
    <View style={styles.thread}>
      <FlatList
        ref={listRef}
        data={groupedMessages}
        keyExtractor={({ message }) => message.id}
        renderItem={({ item: { message, showDay } }) => {
          const mine = message.senderId === currentUserId && !message.isBot;
          return (
            <View>
              {showDay && (
                <View style={styles.dayDivider}>
                  <Text style={styles.dayLabel}>{dayLabel(message.createdAt, language)}</Text>
                </View>
              )}
              <View style={[styles.row, mine ? styles.mineRow : styles.otherRow]}>
                <TouchableOpacity
                  activeOpacity={0.92}
                  disabled={!onMessageLongPress}
                  onLongPress={() => onMessageLongPress?.(message)}
                  style={[
                    styles.bubble,
                    mine ? styles.mineBubble : message.isBot ? styles.botBubble : styles.otherBubble,
                  ]}
                >
                  {!!(message.senderLabel || message.isBot) && (
                    <Text style={[styles.sender, mine && styles.mineSender]}>
                      {message.isBot ? (language === "en" ? "Mamnoon assistant · Bot" : language === "ku" ? "یاریدەدەری ممنون · بۆت" : "مساعد ممنون · البوت") : message.senderLabel || (mine ? (language === "en" ? "You" : language === "ku" ? "تۆ" : "أنت") : (language === "en" ? "User" : language === "ku" ? "بەکارهێنەر" : "المستخدم"))}
                    </Text>
                  )}
                  {!!message.replyPreview && (
                    <View style={[styles.replyPreview, mine && styles.mineReplyPreview]}>
                      <Text numberOfLines={2} style={[styles.replyPreviewText, mine && styles.mineReplyPreviewText]}>
                        {message.replyPreview}
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.body, mine && styles.mineBody]}>{message.body}</Text>
                  <View style={styles.messageMeta}>
                    <Text style={[styles.time, mine && styles.mineTime]}>{new Date(message.createdAt).toLocaleTimeString(language === "en" ? "en-US" : language === "ku" ? "ckb-IQ" : "ar-IQ", { hour: "2-digit", minute: "2-digit" })}</Text>
                    {mine && <StatusMark status={message.status} />}
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={(
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>م</Text></View>
            <Text style={styles.emptyText}>{effectiveEmptyText}</Text>
            <Text style={styles.emptyHint}>{language === "en" ? "Your conversation stays private within Mamnoon" : language === "ku" ? "گفتوگۆکەت لە ناو ممنوندا تایبەت دەمێنێتەوە" : "محادثتك مع الطرف الآخر تبقى خاصة ضمن ممنون"}</Text>
          </View>
        )}
        style={styles.messages}
        contentContainerStyle={[
          styles.messagesContent,
          messages.length === 0 && styles.messagesEmptyContent,
        ]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        initialNumToRender={18}
        maxToRenderPerBatch={12}
        updateCellsBatchingPeriod={40}
        windowSize={9}
        removeClippedSubviews
      />

      {showQuickReplies && quickReplies.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.quickReplies}
        >
          {quickReplies.map(reply => (
            <Animated.View key={reply} style={{ transform: [{ scale: shortcutPulse }] }}>
              <TouchableOpacity
                activeOpacity={0.78}
                style={[styles.quickReply, QUICK_REPLY_COLORS[quickReplies.indexOf(reply) % QUICK_REPLY_COLORS.length]]}
                disabled={busy}
                onPress={() => onSend(reply)}
                accessibilityRole="button"
              >
                <Text style={styles.quickReplyText}>{reply}</Text>
              </TouchableOpacity>
            </Animated.View>
          ))}
        </ScrollView>
      )}

      {footer}

      {!readOnly && (
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.inputShell}>
          <TextInput
            value={draft}
            onChangeText={onDraftChange}
            style={styles.input}
            placeholder={effectivePlaceholder}
            placeholderTextColor={palette.muted}
            textAlign="right"
            multiline
            maxLength={4000}
            returnKeyType="send"
            onSubmitEditing={() => onSend()}
          />
          <Text style={styles.inputHint}>{draft.length > 0 ? draft.length.toLocaleString("ar-IQ") : ""}</Text>
        </View>
        <TouchableOpacity
          disabled={!draft.trim() || busy}
          onPress={() => onSend()}
          style={[styles.send, (!draft.trim() || busy) && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel={language === "en" ? "Send message" : language === "ku" ? "ناردنی پەیام" : "إرسال الرسالة"}
        >
          <Text style={styles.sendText}>{busy ? "…" : "➤"}</Text>
        </TouchableOpacity>
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { flex: 1, minHeight: 0, backgroundColor: palette.pageCanvas },
  messages: { flex: 1 },
  messagesContent: { paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.lg, gap: 8 },
  messagesEmptyContent: { flexGrow: 1, justifyContent: "center" },
  empty: { alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingVertical: 38, gap: 8 },
  emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.brandSoft, alignItems: "center", justifyContent: "center", marginBottom: 5 },
  emptyIconText: { color: palette.brand, fontSize: 23, fontWeight: "900" },
  emptyText: { color: palette.ink, fontSize: 13, fontWeight: "900", textAlign: "center" },
  emptyHint: { color: palette.muted, fontSize: 10, textAlign: "center", lineHeight: 16 },
  dayDivider: { alignSelf: "center", minHeight: 25, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, marginVertical: 8 },
  dayLabel: { color: palette.muted, fontSize: 11.5, fontWeight: "700" },
  row: { width: "100%", flexDirection: "row", marginVertical: 1.25 },
  mineRow: { justifyContent: "flex-end" },
  otherRow: { justifyContent: "flex-start" },
  bubble: { maxWidth: "80%", minWidth: 72, paddingHorizontal: 12, paddingTop: 7, paddingBottom: 7, borderRadius: 12, gap: 4 },
  mineBubble: { backgroundColor: palette.brand, borderBottomRightRadius: 5 },
  otherBubble: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderBottomLeftRadius: 5 },
  botBubble: { backgroundColor: "#EEE9FF", borderBottomLeftRadius: 5 },
  sender: { fontSize: 9, fontWeight: "900", color: palette.brand, textAlign: "right" },
  mineSender: { color: "rgba(255,255,255,0.82)" },
  replyPreview: { borderRightWidth: 3, borderRightColor: palette.brand, backgroundColor: palette.pageCanvas, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6 },
  mineReplyPreview: { borderRightColor: "#F3D88A", backgroundColor: "rgba(0,0,0,0.12)" },
  replyPreviewText: { color: palette.ink, fontSize: 10, textAlign: "right" },
  mineReplyPreviewText: { color: palette.white },
  body: { color: palette.ink, fontSize: 14.5, textAlign: "right", lineHeight: 20 },
  mineBody: { color: palette.white },
  messageMeta: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 4 },
  time: { color: palette.muted, fontSize: 11, textAlign: "left" },
  mineTime: { color: "rgba(255,255,255,0.72)" },
  status: { color: "rgba(255,255,255,0.72)", fontSize: 10, fontWeight: "900" },
  statusRead: { color: "#8DD7FF" },
  quickReplies: { paddingHorizontal: 12, paddingVertical: 9, gap: 9, alignItems: "center" },
  quickReply: { minHeight: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 15, paddingVertical: 10, justifyContent: "center", elevation: 2 },
  quickReplyText: { color: "#17345C", fontSize: 13, fontWeight: "900" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, borderTopWidth: 1, borderTopColor: palette.line, backgroundColor: palette.surface, elevation: 8 },
  inputShell: { flex: 1, minHeight: 44, maxHeight: 118, borderWidth: 1, borderColor: palette.line, borderRadius: 22, backgroundColor: palette.canvas, paddingHorizontal: 13, paddingVertical: 5, justifyContent: "center" },
  input: { minHeight: 32, maxHeight: 96, paddingVertical: 5, color: palette.ink, fontSize: 15, textAlignVertical: "center" },
  inputHint: { color: palette.muted, fontSize: 8, textAlign: "left", minHeight: 9 },
  send: { width: 46, height: 46, justifyContent: "center", alignItems: "center", borderRadius: 23, backgroundColor: palette.brand },
  disabled: { opacity: 0.4 },
  sendText: { color: palette.white, fontWeight: "900", fontSize: 20, transform: [{ rotate: "180deg" }] },
});

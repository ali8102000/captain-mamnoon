import { Image, StyleSheet, Text, TouchableOpacity, View, useColorScheme, type GestureResponderHandlers } from "react-native";
import { useState } from "react";
import Svg, { Path } from "react-native-svg";

const ICONS = {
  call: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
  chat: "M4 4h16v13H9l-5 4V4ZM8 9h8M8 13h6",
  wallet: "M3 6h18v12H3V6ZM3 10h18",
  destination: "M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11ZM12 8v4M10 10h4",
  options: "M4 7h16M7 12h10M10 17h4",
  safety: "M12 3 19 5.5V11c0 4.5-2.8 8-7 10-4.2-2-7-5.5-7-10V5.5L12 3Z",
  chevron: "m14 6-6 6 6 6",
} as const;

function Icon({ name, color, size = 22 }: { name: keyof typeof ICONS; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ICONS[name]} fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export type TripInfoRow = { icon: "destination" | "options"; label: string; onPress: () => void; disabled?: boolean };

type Props = {
  title: string;
  name: string;
  subtitle?: string;
  avatarUrl?: string | null;
  plate?: string;
  expanded: boolean;
  panHandlers?: GestureResponderHandlers;
  /** Height of the part shown in the default (half-open) state. */
  onSummaryHeight?: (height: number) => void;
  onCall?: () => void;
  onChat?: () => void;
  unreadCount?: number;
  payment?: { title: string; hint: string; warning?: boolean; actionLabel?: string; onAction?: () => void; busy?: boolean };
  details?: { label: string; value: string }[];
  rows?: TripInfoRow[];
  onSafety?: () => void;
  cancelLabel?: string;
  onCancel?: () => void;
};

export function TripInfoCard({
  title, name, subtitle, avatarUrl, plate, expanded, panHandlers, onSummaryHeight, onCall, onChat,
  unreadCount = 0, payment, details = [], rows = [], onSafety, cancelLabel, onCancel,
}: Props) {
  const dark = useColorScheme() === "dark";
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const ink = dark ? "#F8FAFC" : "#1F2937";
  const muted = dark ? "#AAB6C5" : "#6B7280";
  const line = dark ? "#2D3948" : "#E7E9ED";
  const soft = dark ? "#1A2634" : "#F6F7FB";
  const brand = dark ? "#7DA2FF" : "#1313E8";
  const danger = dark ? "#FF8A80" : "#D92D20";

  return (
    <View>
      <View {...panHandlers} onLayout={(event) => onSummaryHeight?.(event.nativeEvent.layout.height)}>
        <Text style={[styles.title, { color: ink }]}>{title}</Text>

        <View style={styles.identity}>
          <View style={styles.person}>
            <View style={[styles.avatar, { backgroundColor: soft }]}>
              {avatarUrl && failedAvatar !== avatarUrl
                ? <Image source={{ uri: avatarUrl }} style={styles.avatarImage} onError={() => setFailedAvatar(avatarUrl)} />
                : <Text style={[styles.avatarLetter, { color: brand }]}>{(name || "؟")[0]}</Text>}
            </View>
            <View style={styles.personText}>
              <Text style={[styles.name, { color: ink }]} numberOfLines={2}>{name}</Text>
              {!!subtitle && <Text style={[styles.subtitle, { color: muted }]}>{subtitle}</Text>}
            </View>
          </View>
          {!!plate && (
            <View style={styles.plate} accessibilityLabel={`رقم اللوحة ${plate}`}>
              <Text style={styles.plateNumber} numberOfLines={1} adjustsFontSizeToFit>{plate}</Text>
              <View style={styles.plateDivider} />
              <Text style={styles.plateFooter}>رقم اللوحة</Text>
            </View>
          )}
        </View>

        {(onCall || onChat) && (
          <View style={styles.contact}>
            {onCall && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="اتصال هاتفي" onPress={onCall} style={[styles.call, { backgroundColor: soft }]}>
                <Icon name="call" color={brand} />
              </TouchableOpacity>
            )}
            {onChat && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="فتح المحادثة" onPress={onChat} style={[styles.chat, { backgroundColor: soft }]}>
                <Icon name="chat" color={brand} />
                <Text style={[styles.chatText, { color: brand }]}>مراسلة...</Text>
                {unreadCount > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text></View>}
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={[styles.band, { backgroundColor: soft }]} />

        {payment && (
          <View style={styles.row}>
            <Icon name="wallet" color={muted} />
            <View style={styles.rowBody}>
              <Text style={[styles.rowTitle, { color: payment.warning ? danger : ink }]}>{payment.title}</Text>
              <Text style={[styles.rowHint, { color: muted }]}>{payment.hint}</Text>
            </View>
            {payment.onAction && (
              <TouchableOpacity disabled={payment.busy} onPress={payment.onAction} style={[styles.pay, payment.busy && styles.disabled]}>
                <Text style={styles.payText}>{payment.busy ? "..." : payment.actionLabel}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {details.map((item) => (
          <View key={item.label} style={styles.detail}>
            <Text style={[styles.rowHint, { color: muted }]}>{item.label}</Text>
            <Text style={[styles.detailValue, { color: ink }]}>{item.value}</Text>
          </View>
        ))}
      </View>

      {expanded && (
        <View>
          {rows.map((item) => (
            <TouchableOpacity key={item.label} accessibilityRole="button" disabled={item.disabled} onPress={item.onPress} style={[styles.row, styles.divided, { borderTopColor: line }, item.disabled && styles.disabled]}>
              <Icon name={item.icon} color={muted} />
              <View style={styles.rowBody}><Text style={[styles.rowTitle, { color: ink }]}>{item.label}</Text></View>
              <Icon name="chevron" color={muted} size={18} />
            </TouchableOpacity>
          ))}
          {(onSafety || onCancel) && (
            <View style={[styles.footer, { borderTopColor: line }]}>
              {onSafety && (
                <TouchableOpacity accessibilityRole="button" onPress={onSafety} style={styles.footerButton}>
                  <Icon name="safety" color="#0B8BCB" />
                  <Text style={[styles.rowTitle, { color: ink }]}>أمان</Text>
                </TouchableOpacity>
              )}
              {onCancel && (
                <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={styles.footerButton}>
                  <Text style={[styles.rowTitle, { color: danger }]}>{cancelLabel}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: "800", textAlign: "center", paddingHorizontal: 16, paddingBottom: 12 },
  identity: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 18 },
  person: { flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  avatar: { width: 52, height: 52, borderRadius: 26, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  avatarImage: { width: "100%", height: "100%" },
  avatarLetter: { fontSize: 20, fontWeight: "900" },
  personText: { flex: 1, alignItems: "flex-end", gap: 2 },
  name: { fontSize: 15, fontWeight: "700", textAlign: "right" },
  subtitle: { fontSize: 11, textAlign: "right" },
  plate: { width: 128, borderWidth: 1.5, borderColor: "#6B7280", borderRadius: 8, backgroundColor: "#FFFFFF", paddingHorizontal: 8, paddingVertical: 6 },
  plateNumber: { color: "#111827", fontSize: 18, fontWeight: "800", textAlign: "center", letterSpacing: 2 },
  plateDivider: { height: 1, backgroundColor: "#9CA3AF", marginVertical: 4 },
  plateFooter: { color: "#111827", fontSize: 10, textAlign: "center" },
  contact: { flexDirection: "row-reverse", gap: 14, paddingHorizontal: 18, paddingTop: 16 },
  call: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  chat: { flex: 1, height: 48, borderRadius: 24, flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 18 },
  chatText: { fontSize: 15, fontWeight: "700" },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  band: { height: 8, marginTop: 14 },
  row: { minHeight: 62, flexDirection: "row-reverse", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 10 },
  divided: { borderTopWidth: 1 },
  rowBody: { flex: 1, alignItems: "flex-end", gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: "700", textAlign: "right" },
  rowHint: { fontSize: 12, textAlign: "right" },
  pay: { backgroundColor: "#1313E8", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 11 },
  payText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  detail: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 18, paddingVertical: 5 },
  detailValue: { fontSize: 13, fontWeight: "800" },
  footer: { flexDirection: "row-reverse", borderTopWidth: 1 },
  footerButton: { flex: 1, minHeight: 60, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8 },
  disabled: { opacity: 0.5 },
});

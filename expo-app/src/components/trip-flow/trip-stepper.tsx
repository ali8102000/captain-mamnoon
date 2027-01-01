import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { tripStageIndex } from "./trip-stage";

type Props = { status: string; arrivedAt?: string | null; isService?: boolean };

function TripStepperBase({ status, arrivedAt, isService }: Props) {
  const current = tripStageIndex(status, arrivedAt);
  if (current < 0) return null;
  const labels = ["أُرسل", "قُبل", "وصل", isService ? "التنفيذ" : "الرحلة", "اكتمل"];
  return (
    <View style={styles.card} accessible accessibilityLabel={`المرحلة ${current + 1} من ${labels.length}: ${labels[current]}`}>
      {labels.map((label, index) => {
        const done = index < current || status === "completed";
        const active = index === current && !done;
        return (
          <View key={label} style={styles.step}>
            <View style={styles.rail}>
              <View style={[styles.line, index === 0 && styles.invisible, index <= current && styles.lineOn]} />
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                <Text style={[styles.mark, (done || active) && styles.markOn]}>{done ? "✓" : index + 1}</Text>
              </View>
              <View style={[styles.line, index === labels.length - 1 && styles.invisible, index < current && styles.lineOn]} />
            </View>
            <Text numberOfLines={1} style={[styles.label, (done || active) && styles.labelOn]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export const TripStepper = memo(TripStepperBase);

const styles = StyleSheet.create({
  // المرحلة الأولى على اليمين في كل الأجهزة.
  card: { flexDirection: "row-reverse", direction: "ltr", backgroundColor: "#FFFFFF", borderRadius: 18, paddingVertical: 12, paddingHorizontal: 6, marginBottom: 10, borderWidth: 1, borderColor: "#E2E8F0" },
  step: { flex: 1, alignItems: "center", gap: 6 },
  rail: { flexDirection: "row-reverse", alignItems: "center", alignSelf: "stretch" },
  line: { flex: 1, height: 3, backgroundColor: "#E2E8F0" },
  lineOn: { backgroundColor: "#0D9B70" },
  invisible: { opacity: 0 },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#F1F5F9", borderWidth: 2, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center" },
  dotDone: { backgroundColor: "#0D9B70", borderColor: "#0D9B70" },
  dotActive: { backgroundColor: "#063D32", borderColor: "#86EFAC" },
  mark: { fontSize: 12, fontWeight: "900", color: "#94A3B8" },
  markOn: { color: "#FFFFFF" },
  label: { fontSize: 10, fontWeight: "700", color: "#94A3B8" },
  labelOn: { color: "#063D32", fontWeight: "900" },
});

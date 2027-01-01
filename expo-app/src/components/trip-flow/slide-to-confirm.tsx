import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, PanResponder, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

type Props = { label: string; onConfirm: () => void; busy?: boolean; disabled?: boolean; color?: string };

const HEIGHT = 60;
const KNOB = 52;
const PAD = 4;
const RETURN = { damping: 26, stiffness: 220, overshootClamping: true };

/** اسحب من اليمين إلى اليسار للتأكيد: يمنع القبول أو الإتمام بلمسة خاطئة. */
export function SlideToConfirm({ label, onConfirm, busy = false, disabled = false, color = "#087653" }: Props) {
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const latest = useRef({ width, busy, disabled, onConfirm });
  latest.current = { width, busy, disabled, onConfirm };
  const fired = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const reset = () => {
    fired.current = false;
    x.value = withSpring(0, RETURN);
  };
  useEffect(() => { if (!busy && fired.current) reset(); }, [busy]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const confirm = () => {
    if (fired.current || latest.current.busy || latest.current.disabled) return;
    fired.current = true;
    latest.current.onConfirm();
    // إذا لم يبدأ الإجراء حالة انشغال (ألغى المستخدم مثلاً) يرجع الزر وحده.
    timer.current = setTimeout(() => { if (!latest.current.busy) reset(); }, 1500);
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !latest.current.busy && !latest.current.disabled && !fired.current,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => {
      const max = latest.current.width - KNOB - PAD * 2;
      x.value = Math.max(-max, Math.min(0, g.dx));
    },
    onPanResponderRelease: (_e, g) => {
      const max = latest.current.width - KNOB - PAD * 2;
      if (max > 0 && -g.dx >= max * 0.8) {
        x.value = withTiming(-max, { duration: 120 });
        confirm();
      } else {
        x.value = withSpring(0, RETURN);
      }
    },
    onPanResponderTerminate: () => { x.value = withSpring(0, RETURN); },
  })).current;

  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: color }, disabled && styles.disabled]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={confirm}
    >
      <Text numberOfLines={1} style={styles.label}>{label}</Text>
      <Animated.View {...pan.panHandlers} style={[styles.knob, knobStyle]}>
        {busy ? <ActivityIndicator color={color} /> : <Text style={[styles.arrow, { color }]}>«</Text>}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { direction: "ltr", alignSelf: "stretch", width: "100%", height: HEIGHT, borderRadius: HEIGHT / 2, justifyContent: "center", overflow: "hidden" },
  disabled: { opacity: 0.5 },
  label: { color: "#FFFFFF", fontSize: 16, fontWeight: "900", textAlign: "center", paddingHorizontal: KNOB + 12 },
  knob: { position: "absolute", right: PAD, top: PAD, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 4 },
  arrow: { fontSize: 26, fontWeight: "900" },
});

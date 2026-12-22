import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

const WRITING_STEPS = [
  { width: 45, pause: 110 },
  { width: 90, pause: 140 },
  { width: 135, pause: 100 },
  { width: 180, pause: 130 },
  { width: 225, pause: 110 },
  { width: 270, pause: 0 },
] as const;

export function AnimatedMamnoonSplash() {
  const revealWidth = useRef(new Animated.Value(0)).current;
  const brushOffset = useRef(new Animated.Value(0)).current;
  const brushLean = useRef(new Animated.Value(0)).current;
  const orbRotation = useRef(new Animated.Value(0)).current;
  const orbPulse = useRef(new Animated.Value(0.92)).current;
  const brushOpacity = useRef(new Animated.Value(1)).current;
  const haloOpacity = useRef(new Animated.Value(0.25)).current;
  const bristleGlow = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const writingSteps = WRITING_STEPS.flatMap((step, index) => [
      Animated.parallel([
        Animated.timing(revealWidth, {
          toValue: step.width,
          duration: 410,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(brushOffset, {
          toValue: -step.width,
          duration: 410,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(brushLean, {
          toValue: index % 2 === 0 ? 1 : -1,
          duration: 410,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      ...(step.pause ? [Animated.delay(step.pause)] : []),
    ]);

    const writing = Animated.sequence([
      Animated.delay(180),
      ...writingSteps,
      Animated.delay(140),
      Animated.timing(brushOpacity, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const rotation = Animated.loop(
      Animated.timing(orbRotation, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(orbPulse, { toValue: 1.06, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(orbPulse, { toValue: 0.92, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    const halo = Animated.loop(
      Animated.sequence([
        Animated.timing(haloOpacity, { toValue: 0.62, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(haloOpacity, { toValue: 0.25, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    const bristle = Animated.loop(
      Animated.sequence([
        Animated.timing(bristleGlow, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(bristleGlow, { toValue: 0.45, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );

    writing.start();
    rotation.start();
    pulse.start();
    halo.start();
    bristle.start();

    return () => {
      [writing, rotation, pulse, halo, bristle].forEach((animation) => animation.stop());
      [revealWidth, brushOffset, brushLean, orbRotation, orbPulse, brushOpacity, haloOpacity, bristleGlow]
        .forEach((value) => value.stopAnimation());
    };
  }, [brushLean, brushOffset, brushOpacity, bristleGlow, haloOpacity, orbPulse, orbRotation, revealWidth]);

  const brushRotation = brushLean.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["36deg", "40deg", "44deg"],
  });
  const orbSpin = orbRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={styles.root}>
      <Animated.View pointerEvents="none" style={[styles.halo, { opacity: haloOpacity }]} />
      <View style={styles.wordCanvas}>
        <Animated.View style={[styles.revealWindow, { width: revealWidth }]}>
          <Text accessible accessibilityLabel="ممنون" style={styles.brandName} numberOfLines={1}>
            ممنون
          </Text>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.brush,
            {
              opacity: brushOpacity,
              transform: [{ translateX: brushOffset }, { rotate: brushRotation }],
            },
          ]}
        >
          <View style={styles.brushHandle} />
          <View style={styles.brushGrip} />
          <View style={styles.brushFerrule} />
          <View style={styles.brushBristles} />
          <Animated.View style={[styles.bristleTip, { opacity: bristleGlow }]} />
        </Animated.View>

        <View style={styles.orbTrack}>
          <Animated.View style={{ transform: [{ rotate: orbSpin }, { scale: orbPulse }] }}>
            <View style={styles.orb}>
              <View style={styles.orbMeridian} />
              <View style={styles.orbEquator} />
              <View style={styles.orbHighlight} />
            </View>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#0800FF",
  },
  halo: {
    position: "absolute",
    width: 280,
    height: 150,
    borderRadius: 100,
    backgroundColor: "#D4AF37",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.8,
    shadowRadius: 34,
  },
  wordCanvas: {
    width: 300,
    height: 156,
    justifyContent: "center",
    position: "relative",
  },
  revealWindow: {
    position: "absolute",
    right: 0,
    top: 0,
    height: 100,
    overflow: "hidden",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  brandName: {
    width: 300,
    color: "#FFFFFF",
    fontFamily: "Tajawal_900Black",
    fontSize: 82,
    lineHeight: 100,
    fontWeight: "900",
    textAlign: "right",
    includeFontPadding: false,
    textShadowColor: "rgba(255,255,255,0.34)",
    textShadowRadius: 12,
  },
  brush: {
    position: "absolute",
    zIndex: 3,
    right: -10,
    top: 0,
    width: 22,
    height: 76,
    alignItems: "center",
  },
  brushHandle: {
    width: 11,
    height: 43,
    borderRadius: 6,
    backgroundColor: "#5A321D",
    borderWidth: 1,
    borderColor: "#E8C45A",
    shadowColor: "#000000",
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 3,
  },
  brushGrip: {
    position: "absolute",
    top: 9,
    width: 13,
    height: 5,
    borderRadius: 2,
    backgroundColor: "#E7B83D",
  },
  brushFerrule: {
    position: "absolute",
    top: 39,
    width: 15,
    height: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#FFE7A0",
    backgroundColor: "#B88628",
  },
  brushBristles: {
    position: "absolute",
    top: 45,
    width: 15,
    height: 24,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: "#241A18",
    borderWidth: 1,
    borderColor: "#D5A63A",
  },
  bristleTip: {
    position: "absolute",
    top: 65,
    width: 7,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFE6A0",
    shadowColor: "#FFD76A",
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 5,
  },
  orbTrack: {
    position: "absolute",
    top: 111,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  orb: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: "#F8D36B",
    backgroundColor: "#B78323",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.95,
    shadowRadius: 10,
    elevation: 6,
  },
  orbMeridian: {
    position: "absolute",
    width: 14,
    height: 30,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#FFF0B4",
  },
  orbEquator: {
    width: 30,
    height: 10,
    borderRadius: 8,
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: "#FFF0B4",
  },
  orbHighlight: {
    position: "absolute",
    top: 5,
    left: 7,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
    opacity: 0.85,
  },
});

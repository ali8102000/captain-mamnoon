import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

export function AnimatedMamnoonSplash() {
  const revealWidth = useRef(new Animated.Value(0)).current;
  const penOffset = useRef(new Animated.Value(0)).current;
  const underlineWidth = useRef(new Animated.Value(0)).current;
  const penOpacity = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0.25)).current;

  useEffect(() => {
    const writing = Animated.parallel([
      Animated.timing(revealWidth, {
        toValue: 258,
        duration: 1850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(penOffset, {
        toValue: -258,
        duration: 1850,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(520),
        Animated.timing(underlineWidth, {
          toValue: 232,
          duration: 1050,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]),
    ]);
    const finish = Animated.sequence([
      Animated.delay(1850),
      Animated.timing(penOpacity, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    const glow = Animated.loop(Animated.sequence([
      Animated.timing(glowOpacity, { toValue: 0.75, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(glowOpacity, { toValue: 0.25, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));

    writing.start();
    finish.start();
    glow.start();

    return () => {
      writing.stop();
      finish.stop();
      glow.stop();
      [revealWidth, penOffset, underlineWidth, penOpacity, glowOpacity].forEach((value) => value.stopAnimation());
    };
  }, [glowOpacity, penOffset, penOpacity, revealWidth, underlineWidth]);

  return (
    <View style={styles.root}>
      <View style={styles.brandStage}>
        <Animated.View pointerEvents="none" style={[styles.halo, { opacity: glowOpacity }]} />
        <View style={styles.wordCanvas}>
          <Animated.View style={[styles.revealWindow, { width: revealWidth }]}>
            <Text
              accessible
              accessibilityLabel="ممنون"
              style={styles.brandName}
              numberOfLines={1}
            >
              ممنون
            </Text>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pen,
              { opacity: penOpacity, transform: [{ translateX: Animated.multiply(penOffset, 1) }, { rotate: "38deg" }] },
            ]}
          >
            <View style={styles.penBody} />
            <View style={styles.penBand} />
            <View style={styles.penNib} />
          </Animated.View>
          <Animated.View style={[styles.goldStroke, { width: underlineWidth }]} />
        </View>
      </View>
      <View style={styles.loadingTrack}>
        <View style={styles.loadingLine} />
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
  brandStage: { width: "100%", alignItems: "center", justifyContent: "center" },
  halo: {
    position: "absolute",
    width: 260,
    height: 130,
    borderRadius: 100,
    backgroundColor: "#D4AF37",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.8,
    shadowRadius: 34,
  },
  wordCanvas: { width: 270, height: 126, justifyContent: "center", position: "relative" },
  revealWindow: {
    position: "absolute",
    right: 0,
    top: 5,
    height: 88,
    overflow: "hidden",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  brandName: {
    width: 270,
    color: "#FFFFFF",
    fontFamily: "Tajawal_900Black",
    fontSize: 76,
    lineHeight: 92,
    fontWeight: "900",
    textAlign: "right",
    includeFontPadding: false,
    textShadowColor: "rgba(255,255,255,0.35)",
    textShadowRadius: 12,
  },
  pen: {
    position: "absolute",
    zIndex: 3,
    right: -8,
    top: 2,
    width: 18,
    height: 66,
    alignItems: "center",
  },
  penBody: {
    width: 10,
    height: 43,
    borderRadius: 5,
    backgroundColor: "#101827",
    borderWidth: 1,
    borderColor: "#E8C45A",
  },
  penBand: {
    position: "absolute",
    top: 10,
    width: 13,
    height: 4,
    backgroundColor: "#F3C64E",
    borderRadius: 2,
  },
  penNib: {
    width: 0,
    height: 0,
    marginTop: -1,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 20,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#E7B83D",
  },
  goldStroke: {
    position: "absolute",
    right: 15,
    top: 101,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#F6C84B",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 5,
  },
  loadingTrack: {
    width: 160,
    height: 4,
    borderRadius: 3,
    marginTop: 44,
    backgroundColor: "rgba(255,255,255,0.2)",
    overflow: "hidden",
  },
  loadingLine: { width: "100%", height: 4, borderRadius: 3, backgroundColor: "#FFFFFF" },
});

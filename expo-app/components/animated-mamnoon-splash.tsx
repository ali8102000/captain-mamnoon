import { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";

type AnimatedMamnoonSplashProps = {
  logoSource: ImageSourcePropType;
  backgroundColor?: string;
};

export function AnimatedMamnoonSplash({
  logoSource,
  backgroundColor = "#0800FF",
}: AnimatedMamnoonSplashProps) {
  const dots = useRef([
    { x: new Animated.Value(-34), y: new Animated.Value(0), opacity: new Animated.Value(1) },
    { x: new Animated.Value(0), y: new Animated.Value(-22), opacity: new Animated.Value(1) },
    { x: new Animated.Value(34), y: new Animated.Value(0), opacity: new Animated.Value(1) },
  ]).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.72)).current;
  const glowOpacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const converge = dots.map((dot) => Animated.parallel([
      Animated.timing(dot.x, { toValue: 0, duration: 620, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(dot.y, { toValue: 0, duration: 620, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]));
    const revealLogo = Animated.parallel([
      ...dots.map((dot) => Animated.timing(dot.opacity, { toValue: 0, duration: 260, useNativeDriver: true })),
      Animated.sequence([
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(logoOpacity, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.spring(logoScale, { toValue: 1, speed: 13, bounciness: 5, useNativeDriver: true }),
        ]),
      ]),
    ]);
    const breathing = Animated.loop(Animated.sequence([
      Animated.timing(glowOpacity, { toValue: 0.72, duration: 1250, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(glowOpacity, { toValue: 0.35, duration: 1250, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    const startup = Animated.sequence([
      Animated.parallel(converge),
      revealLogo,
      Animated.delay(120),
    ]);
    startup.start(({ finished }) => {
      if (finished) breathing.start();
    });
    return () => {
      startup.stop();
      breathing.stop();
      [...dots.map((dot) => dot.x), ...dots.map((dot) => dot.y), ...dots.map((dot) => dot.opacity), logoOpacity, logoScale, glowOpacity]
        .forEach((value) => value.stopAnimation());
    };
  }, [dots, glowOpacity, logoOpacity, logoScale]);

  return (
    <View style={[styles.root, { backgroundColor }]}>
      <View style={styles.brandStage}>
        <Animated.View pointerEvents="none" style={[styles.glow, { opacity: glowOpacity }]} />
        <Animated.Image
          source={logoSource}
          resizeMode="contain"
          accessibilityLabel="شعار ممنون"
          style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
        />
        {dots.map((dot, index) => (
          <Animated.View
            key={index}
            style={[
              styles.dot,
              {
                opacity: dot.opacity,
                transform: [{ translateX: dot.x }, { translateY: dot.y }],
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.brandName}>ممنون</Text>
      <Text style={styles.brandLatin}>MAMNOON</Text>
      <View style={styles.loadingTrack}>
        <Animated.View style={[styles.loadingGlow, { opacity: glowOpacity }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brandStage: { width: 190, height: 190, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 150, height: 150, borderRadius: 75, backgroundColor: "#00E58A" },
  logo: { width: 164, height: 164, position: "absolute" },
  dot: { position: "absolute", width: 13, height: 13, borderRadius: 7, backgroundColor: "#FFFFFF", shadowColor: "#FFFFFF", shadowOpacity: 0.9, shadowRadius: 12, elevation: 8 },
  brandName: { color: "#FFFFFF", fontSize: 30, fontWeight: "900", marginTop: 14, letterSpacing: 0.2 },
  brandLatin: { color: "rgba(255,255,255,0.88)", fontSize: 13, fontWeight: "800", letterSpacing: 4, marginTop: 3 },
  loadingTrack: { width: 74, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)", marginTop: 38, overflow: "hidden" },
  loadingGlow: { width: 74, height: 3, borderRadius: 2, backgroundColor: "#FFFFFF" },
});

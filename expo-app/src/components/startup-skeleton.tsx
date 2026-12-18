import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { palette } from "@/styles/theme";

function SkeletonBlock({ width, height, radius = 12, style }: { width: number | string; height: number; radius?: number; style?: object }) {
  const opacity = useRef(new Animated.Value(0.42)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.9, duration: 750, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.42, duration: 750, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: palette.line, opacity }, style]} />;
}

export function StartupSkeleton() {
  return <View style={styles.startup}><SkeletonBlock width={116} height={116} radius={28} /><SkeletonBlock width="58%" height={18} style={{ marginTop: 24 }} /><SkeletonBlock width="78%" height={12} style={{ marginTop: 12 }} /><SkeletonBlock width="88%" height={12} style={{ marginTop: 9 }} /></View>;
}

export function StartupLoadingOverlay() {
  const { loading } = useAuth();
  const pathname = usePathname();
  if (!loading) return null;
  const kind = /map|tracking|live-map/.test(pathname) ? "map" : /history|request|orders/.test(pathname) ? "list" : /profile|account|settings/.test(pathname) ? "profile" : "home";
  return <View pointerEvents="none" style={styles.overlay}>
    {kind === "map" ? <><SkeletonBlock width="100%" height={250} radius={20} /><View style={styles.row}><SkeletonBlock width="42%" height={16} /><SkeletonBlock width="28%" height={16} /></View><SkeletonBlock width="100%" height={76} /></> :
      kind === "list" ? <><SkeletonBlock width="48%" height={22} /><View style={styles.row}><SkeletonBlock width="30%" height={34} /><SkeletonBlock width="30%" height={34} /><SkeletonBlock width="30%" height={34} /></View>{[1,2,3].map(n=><View key={n} style={styles.card}><SkeletonBlock width={58} height={58} radius={14}/><View style={styles.grow}><SkeletonBlock width="70%" height={15}/><SkeletonBlock width="48%" height={11} style={{marginTop:10}}/></View></View>)}</> :
      kind === "profile" ? <><View style={styles.center}><SkeletonBlock width={88} height={88} radius={44}/><SkeletonBlock width="45%" height={17} style={{marginTop:14}}/></View>{[1,2,3,4].map(n=><View key={n} style={styles.card}><SkeletonBlock width={42} height={42}/><View style={styles.grow}><SkeletonBlock width="68%" height={14}/><SkeletonBlock width="38%" height={10} style={{marginTop:8}}/></View></View>)}</> :
      <><SkeletonBlock width="62%" height={22}/><SkeletonBlock width="100%" height={142} radius={20} style={{marginTop:18}}/><View style={styles.row}>{[1,2,3].map(n=><SkeletonBlock key={n} width="30%" height={82} radius={16}/>)}</View><SkeletonBlock width="48%" height={18} style={{marginTop:22}}/>{[1,2].map(n=><SkeletonBlock key={n} width="100%" height={70} radius={16} style={{marginTop:12}}/>)}</>}
  </View>;
}

const styles = StyleSheet.create({
  startup:{flex:1,alignItems:"center",justifyContent:"center",padding:28,backgroundColor:palette.canvasSolid},
  overlay:{position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:40,elevation:40,paddingHorizontal:18,paddingTop:28,backgroundColor:palette.canvasSolid},
  row:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:12,marginTop:18},
  card:{flexDirection:"row",alignItems:"center",gap:14,padding:14,marginTop:12,borderRadius:18,backgroundColor:palette.surface},
  grow:{flex:1,gap:4},
  center:{alignItems:"center",paddingVertical:18},
});

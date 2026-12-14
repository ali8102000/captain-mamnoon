import { View, type ViewStyle } from "react-native";
import { palette, radius } from "@/styles/theme";

type SkeletonProps = {
  width?: ViewStyle["width"];
  height?: ViewStyle["height"];
  radiusValue?: number;
  style?: ViewStyle;
};

export function Skeleton({ width = "100%", height = 16, radiusValue = radius.md, style }: SkeletonProps) {
  return <View style={[{ width, height, borderRadius: radiusValue, backgroundColor: palette.surfaceSoft }, style]} />;
}

export function ChatListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View style={{ gap: 10, paddingTop: 18 }}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
          <Skeleton width={48} height={48} radiusValue={17} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="62%" height={14} />
            <Skeleton width="42%" height={11} />
            <Skeleton width="28%" height={10} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function RequestListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <View style={{ gap: 10, paddingTop: 12 }}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line }}>
          <View style={{ width: 58, gap: 5 }}>
            <Skeleton width={42} height={42} radiusValue={21} />
            <Skeleton width={58} height={48} radiusValue={8} />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="58%" height={14} />
            <Skeleton width="78%" height={10} />
            <Skeleton width="68%" height={10} />
            <Skeleton width="35%" height={10} />
          </View>
          <Skeleton width={58} height={28} radiusValue={radius.pill} />
        </View>
      ))}
    </View>
  );
}

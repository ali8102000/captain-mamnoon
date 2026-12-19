import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Marker } from "@/components/mamnoon-map";
import { SvgXml } from "react-native-svg";

export type ProviderMarkerRole = "captain" | "usta" | "carrier" | "partner";
export type LargeVehicleMarkerType = "kia_cargo" | "kia_passenger" | "bus";
export type ProviderMarkerCoordinate = {
  latitude: number;
  longitude: number;
};

type Props = {
  role: ProviderMarkerRole;
  vehicleType?: LargeVehicleMarkerType | null;
  coordinate: ProviderMarkerCoordinate;
  heading?: number | null;
  title?: string;
  animated?: boolean;
};

const ROLE_STYLE: Record<ProviderMarkerRole, { color: string; title: string }> = {
  captain: { color: "#2563EB", title: "موقع الكابتن" },
  usta: { color: "#D97706", title: "موقع الأُسطة" },
  carrier: { color: "#0F766E", title: "موقع سيارة النقل" },
  partner: { color: "#7C3AED", title: "موقع الشريك" },
};

function validHeading(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 360;
}

function bearingBetween(from: ProviderMarkerCoordinate, to: ProviderMarkerCoordinate) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const degrees = (value: number) => (value * 180) / Math.PI;
  const lat1 = radians(from.latitude);
  const lat2 = radians(to.latitude);
  const deltaLng = radians(to.longitude - from.longitude);
  const y = Math.sin(deltaLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
  return (degrees(Math.atan2(y, x)) + 360) % 360;
}

function shortestTurn(from: number, to: number) {
  const normalized = ((to % 360) + 360) % 360;
  const delta = ((normalized - (from % 360) + 540) % 360) - 180;
  return from + delta;
}

const ROLE_MARKER_SVGS: Record<ProviderMarkerRole, string> = {
  captain: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs><linearGradient id="taxiBody" x1="0" y1="0" x2="0.2" y2="1"><stop stop-color="#fff36a"/><stop offset=".42" stop-color="#f7c928"/><stop offset="1" stop-color="#c98408"/></linearGradient><linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d8f3ff"/><stop offset="1" stop-color="#344d60"/></linearGradient><filter id="shadow"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <ellipse cx="80" cy="139" rx="54" ry="8" fill="#17345b" opacity=".22" filter="url(#shadow)"/><ellipse cx="80" cy="137" rx="57" ry="13" fill="#3b82f6" opacity=".12"/><ellipse cx="80" cy="137" rx="48" ry="9" fill="none" stroke="#3b82f6" stroke-width="3" opacity=".85"/>
    <path d="M40 83 44 57Q47 43 61 39L68 28Q72 22 81 22h18q9 0 14 9l8 12q9 4 11 16l3 24-7 17q-4 8-14 8H55q-10 0-13-9Z" fill="url(#taxiBody)" stroke="#8b650d" stroke-width="2.5"/>
    <path d="m57 49 9-14q3-4 10-4h20q7 0 10 5l9 13-5 28H61Z" fill="url(#glass)" stroke="#526779" stroke-width="2"/><path d="M81 32v44M61 50h55" stroke="#c6d6de" stroke-width="2"/>
    <path d="M48 82h64l-3 19H54Z" fill="#e5a916"/><path d="M47 88h10v12H47Zm56 0h10v12h-10Z" fill="#a8201e"/><rect x="69" y="91" width="22" height="8" rx="2" fill="#f4f7fa" stroke="#777" stroke-width="1"/><path d="M70 105h21" stroke="#fff3b0" stroke-width="2"/><rect x="73" y="18" width="16" height="7" rx="2" fill="#f9d638" stroke="#8b650d"/><text x="81" y="23.5" font-size="5" text-anchor="middle" fill="#292929" font-weight="bold">TAXI</text>
    <path d="M39 78h7v17h-7m75-17h7v17h-7" fill="#283849"/><circle cx="54" cy="104" r="7" fill="#202a35"/><circle cx="108" cy="104" r="7" fill="#202a35"/><circle cx="54" cy="104" r="3" fill="#aebbc5"/><circle cx="108" cy="104" r="3" fill="#aebbc5"/>
  </svg>`,
  usta: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs><linearGradient id="shirt" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffad43"/><stop offset="1" stop-color="#d96519"/></linearGradient><linearGradient id="pants" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2778b7"/><stop offset="1" stop-color="#123c69"/></linearGradient><filter id="shadow"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <ellipse cx="80" cy="141" rx="50" ry="8" fill="#15314b" opacity=".2" filter="url(#shadow)"/><ellipse cx="80" cy="137" rx="55" ry="12" fill="#f59e0b" opacity=".14"/><ellipse cx="80" cy="137" rx="47" ry="9" fill="none" stroke="#e9a23b" stroke-width="3"/>
    <path d="M56 47q3-23 25-23 23 0 25 24l-5 6H59Z" fill="#24639b"/><path d="M57 45q23-17 49 0l-3 7H59Z" fill="#174a7b"/><ellipse cx="81" cy="56" rx="21" ry="24" fill="#d99667"/><path d="M62 55q2-22 20-22 18 0 20 20-9-7-19-7-10 0-21 9" fill="#263b50"/><circle cx="73" cy="57" r="2" fill="#182b3d"/><circle cx="89" cy="57" r="2" fill="#182b3d"/><path d="M74 68q7 6 14 0" fill="none" stroke="#8b452e" stroke-width="2" stroke-linecap="round"/>
    <path d="M58 83q2-12 17-13h13q14 2 17 14l-5 27H62Z" fill="url(#shirt)" stroke="#a54c1d" stroke-width="2"/><path d="M70 77v30m19-30v30" stroke="#f7c98b" stroke-width="3"/><path d="M63 107h43l-4 29H83l-3-17-4 17H61Z" fill="url(#pants)" stroke="#153b61" stroke-width="2"/><path d="M60 135h18l-1 7H58Zm24 0h18l3 7H84Z" fill="#563b2b"/><path d="M59 84 47 102l8 5 12-15m39-7 9 18-7 5-11-15" fill="none" stroke="#d99667" stroke-width="9" stroke-linecap="round"/><path d="M112 91q7-8 10-2l-1 12q-7 8-12-1" fill="#d99667"/><path d="M55 104h48v8H55Z" fill="#6e4b2f"/><rect x="69" y="105" width="10" height="12" rx="2" fill="#d9a441"/><path d="m45 97 8-10 4 4-8 12" stroke="#b9c7d3" stroke-width="4" stroke-linecap="round"/>
  </svg>`,
  carrier: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
    <defs><linearGradient id="van" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".55" stop-color="#dce5eb"/><stop offset="1" stop-color="#8999a5"/></linearGradient><linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d8f3ff"/><stop offset="1" stop-color="#33495c"/></linearGradient><filter id="shadow"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <ellipse cx="80" cy="140" rx="55" ry="8" fill="#17345b" opacity=".22" filter="url(#shadow)"/><ellipse cx="80" cy="137" rx="57" ry="13" fill="#3b82f6" opacity=".12"/><ellipse cx="80" cy="137" rx="48" ry="9" fill="none" stroke="#3b82f6" stroke-width="3"/>
    <path d="M42 51q1-13 15-17l10-13q4-5 13-5h26q10 0 15 9l7 12q7 5 8 15v47q0 10-11 12H52q-11-2-11-13Z" fill="url(#van)" stroke="#667987" stroke-width="2.5"/>
    <path d="M53 45 68 25q3-4 10-4h26q7 0 10 7l8 17Z" fill="url(#glass)" stroke="#526779" stroke-width="2"/><path d="M82 23v22" stroke="#c6d6de" stroke-width="2"/><path d="M45 51h72v43H45Z" fill="#e6edf1" opacity=".5"/><path d="M46 90h69v10H46Z" fill="#d8e0e6"/><rect x="69" y="91" width="23" height="8" rx="2" fill="#fff" stroke="#777"/><path d="M46 80h8v14h-8m62-14h8v14h-8" fill="#b32624"/><circle cx="57" cy="106" r="8" fill="#202a35"/><circle cx="108" cy="106" r="8" fill="#202a35"/><circle cx="57" cy="106" r="3" fill="#b9c5cf"/><circle cx="108" cy="106" r="3" fill="#b9c5cf"/>
    <path d="M49 61h62" stroke="#fff" stroke-width="2" opacity=".8"/><path d="M62 69h37" stroke="#8ba0ae" stroke-width="2"/>
  </svg>`,
  partner: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><ellipse cx="80" cy="135" rx="42" ry="10" fill="#7c3aed" opacity=".15"/><path d="M80 18c-25 0-43 18-43 42 0 31 43 76 43 76s43-45 43-76c0-24-18-42-43-42Z" fill="#7c3aed" stroke="#fff" stroke-width="5"/><circle cx="80" cy="60" r="18" fill="#fff"/><path d="M66 61h28v18H66Zm-4-4 18-12 18 12" fill="none" stroke="#7c3aed" stroke-width="4" stroke-linejoin="round"/></svg>`,
};


const CARRIER_VARIANT_SVGS: Partial<Record<LargeVehicleMarkerType, string>> = {
  bus: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><defs><linearGradient id="busBody" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fefefe"/><stop offset=".6" stop-color="#d9e4eb"/><stop offset="1" stop-color="#8498a7"/></linearGradient><linearGradient id="busGlass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d9f4ff"/><stop offset="1" stop-color="#35536b"/></linearGradient></defs><ellipse cx="80" cy="139" rx="57" ry="9" fill="#17345b" opacity=".2"/><ellipse cx="80" cy="137" rx="48" ry="9" fill="none" stroke="#0f766e" stroke-width="3"/><path d="M39 48q0-15 14-15h54q14 0 14 15v55q0 9-10 10H49q-10-1-10-10Z" fill="url(#busBody)" stroke="#526b7b" stroke-width="3"/><rect x="48" y="41" width="64" height="34" rx="5" fill="url(#busGlass)" stroke="#526b7b" stroke-width="2"/><path d="M69 42v32m22-32v32" stroke="#b9d1dd" stroke-width="2"/><path d="M44 82h72v15H44Z" fill="#e7edf1"/><rect x="68" y="85" width="24" height="8" rx="2" fill="#fff" stroke="#758592"/><path d="M42 99h8v10h-8m68-10h8v10h-8" fill="#c52d2d"/><circle cx="55" cy="111" r="8" fill="#202a35"/><circle cx="105" cy="111" r="8" fill="#202a35"/><circle cx="55" cy="111" r="3" fill="#c6d1da"/><circle cx="105" cy="111" r="3" fill="#c6d1da"/></svg>`,
  kia_cargo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><defs><linearGradient id="truck" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f8fbff"/><stop offset=".55" stop-color="#cbd8e0"/><stop offset="1" stop-color="#8294a1"/></linearGradient><linearGradient id="cab" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#d8f3ff"/><stop offset="1" stop-color="#354e62"/></linearGradient></defs><ellipse cx="80" cy="140" rx="56" ry="8" fill="#17345b" opacity=".2"/><ellipse cx="80" cy="137" rx="48" ry="9" fill="none" stroke="#0f766e" stroke-width="3"/><path d="M38 42h69v58H38Z" fill="url(#truck)" stroke="#526b7b" stroke-width="3"/><path d="M107 63h16l11 17v20h-27Z" fill="#dce6ec" stroke="#526b7b" stroke-width="3"/><path d="M111 68h10l7 12h-17Z" fill="url(#cab)" stroke="#526b7b" stroke-width="2"/><path d="M43 48h58v45H43Z" fill="#eef4f7" stroke="#9aabb7"/><path d="M45 96h88" stroke="#fff" stroke-width="3"/><rect x="67" y="101" width="24" height="7" rx="2" fill="#fff" stroke="#758592"/><circle cx="55" cy="109" r="9" fill="#202a35"/><circle cx="115" cy="109" r="9" fill="#202a35"/><circle cx="55" cy="109" r="3.5" fill="#c6d1da"/><circle cx="115" cy="109" r="3.5" fill="#c6d1da"/></svg>`
};

export function ProviderRoleIllustration({ role, vehicleType, size = 82 }: { role: ProviderMarkerRole; vehicleType?: LargeVehicleMarkerType | null; size?: number }) {
  const resolvedRole = role === "carrier"
    ? "carrier"
    : role;
  const xml = resolvedRole === "carrier"
    ? (vehicleType && CARRIER_VARIANT_SVGS[vehicleType]) || ROLE_MARKER_SVGS.carrier
    : ROLE_MARKER_SVGS[resolvedRole];
  const accessibilityLabel = role === "captain"
    ? "سيارة أجرة صفراء"
    : role === "usta"
      ? "فني خدمات"
      : role === "partner"
        ? "موقع الشريك"
        : vehicleType === "bus"
          ? "باص نقل"
          : vehicleType === "kia_passenger"
            ? "سيارة ركاب"
            : "شاحنة نقل";
  return <SvgXml xml={xml} width={size} height={size} accessible accessibilityLabel={accessibilityLabel} />;
}

function RoleGlyph({ role, vehicleType }: { role: ProviderMarkerRole; vehicleType?: LargeVehicleMarkerType | null }) {
  return <ProviderRoleIllustration role={role} vehicleType={vehicleType} />;
}

/** Smoothly interpolated provider marker with a distinct icon for each work category. */
export function ProviderLocationMarker({ role, vehicleType, coordinate, heading, title, animated = true }: Props) {
  const initialHeading = validHeading(heading) ? heading : 0;
  const rotation = useRef(new Animated.Value(initialHeading)).current;
  const previousCoordinate = useRef(coordinate);
  const previousHeading = useRef(initialHeading);
  const color = ROLE_STYLE[role].color;
  const rotationDegrees = rotation.interpolate({
    inputRange: [-36000, 36000],
    outputRange: ["-36000deg", "36000deg"],
    extrapolate: "extend",
  });

  useEffect(() => {
    const nextCoordinate = coordinate;
    const movedEnough =
      Math.abs(nextCoordinate.latitude - previousCoordinate.current.latitude) > 0.000001 ||
      Math.abs(nextCoordinate.longitude - previousCoordinate.current.longitude) > 0.000001;



    const nextHeading = validHeading(heading)
      ? heading
      : movedEnough
        ? bearingBetween(previousCoordinate.current, nextCoordinate)
        : previousHeading.current;
    const smoothTarget = shortestTurn(previousHeading.current, nextHeading);

    if (animated && Math.abs(smoothTarget - previousHeading.current) > 0.5) {
      Animated.timing(rotation, {
        toValue: smoothTarget,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (!animated) {
      rotation.setValue(smoothTarget);
    }

    previousCoordinate.current = nextCoordinate;
    previousHeading.current = smoothTarget;
  }, [animated, coordinate.latitude, coordinate.longitude, heading, rotation]);

  return (
    <Marker
      coordinate={coordinate}
      animated={animated}
      anchor={{ x: 0.5, y: 0.86 }}
      title={title || ROLE_STYLE[role].title}
      tracksViewChanges
      flat={role !== "partner"}
    >
      <Animated.View
        style={[
          styles.marker,
          { borderColor: color, transform: [{ rotate: rotationDegrees }] },
          role === "partner" && styles.partnerMarker,
        ]}
      >
        <View style={[styles.glyphWrap, role === "partner" && styles.partnerGlyphWrap]}>
          <RoleGlyph role={role} vehicleType={vehicleType} />
        </View>
        {role !== "partner" ? <View style={[styles.directionNose, { borderBottomColor: color }]} /> : null}
      </Animated.View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  marker: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: "transparent",
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    elevation: 9,
    shadowColor: "#0F172A",
    shadowOpacity: 0.22,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 3 },
  },
  glyphWrap: { alignItems: "center", justifyContent: "center" },
  symbol: { fontSize: 27, lineHeight: 34, textAlign: "center" },
  directionNose: {
    display: "none",
    position: "absolute",
    top: -7,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 9,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  partnerMarker: { width: 86, height: 86, borderRadius: 43 },
  partnerGlyphWrap: { transform: [{ rotate: "0deg" }] },
});

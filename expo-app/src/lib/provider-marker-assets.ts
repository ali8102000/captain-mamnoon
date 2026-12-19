import type { ImageSourcePropType } from "react-native";

export const PROVIDER_MARKER_ASSETS = {
  captain: require("../../assets/markers/captain-car-3d.png"),
  usta: require("../../assets/markers/usta-technician-3d.png"),
  kiaCargo: require("../../assets/markers/kia-cargo-3d.png"),
  kiaPassenger: require("../../assets/markers/kia-passenger-iraqi-3d.png"),
} as const satisfies Record<string, ImageSourcePropType>;

export function providerMarkerImage(
  role: "captain" | "usta" | "carrier" | "partner",
  vehicleType?: "kia_cargo" | "kia_passenger" | "bus" | null,
): ImageSourcePropType | null {
  if (role === "captain") return PROVIDER_MARKER_ASSETS.captain;
  if (role === "usta") return PROVIDER_MARKER_ASSETS.usta;
  if (role !== "carrier") return null;
  return vehicleType === "kia_cargo"
    ? PROVIDER_MARKER_ASSETS.kiaCargo
    : PROVIDER_MARKER_ASSETS.kiaPassenger;
}

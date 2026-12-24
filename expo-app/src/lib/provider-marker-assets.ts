import type { ImageSourcePropType } from "react-native";
import captainCar3d from "../../assets/markers/captain-car-3d.png";
import ustaTechnician3d from "../../assets/markers/usta-technician-3d.png";
import kiaCargo3d from "../../assets/markers/kia-cargo-3d.png";
import kiaPassenger3d from "../../assets/markers/kia-passenger-iraqi-3d.png";

export const PROVIDER_MARKER_ASSETS = {
  captain: captainCar3d,
  usta: ustaTechnician3d,
  kiaCargo: kiaCargo3d,
  kiaPassenger: kiaPassenger3d,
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

import { Appearance } from "react-native";

// Mamnoon shared visual system. Keep semantic token names stable so existing
// screens inherit the new identity without changing their layouts or behavior.
const lightPalette = {
  ink: "#17324D",
  muted: "#647C91",
  canvas: "#F4FAFF",
  pageCanvas: "transparent",
  canvasSolid: "#F4FAFF",
  surface: "#FFFFFF",
  surfaceSoft: "#E8F5FF",
  line: "#D6E8F5",
  brand: "#1687D4",
  brandDeep: "#075A9A",
  brandGlow: "#39A9F5",
  brandSoft: "#E8F5FF",
  gold: "#D9A441",
  goldSoft: "#FFF5DE",
  success: "#138A4B",
  danger: "#C93636",
  dangerSoft: "#FBEAEA",
  white: "#FFFFFF",
  shadow: "rgba(12, 74, 120, 0.10)",
} as const;

const darkPalette = {
  ink: "#F1F7F3",
  muted: "#B5C5BA",
  canvas: "#071827",
  pageCanvas: "transparent",
  canvasSolid: "#071827",
  surface: "#102A40",
  surfaceSoft: "#1B3023",
  line: "#27516F",
  brand: "#39A9F5",
  brandDeep: "#1687D4",
  brandGlow: "#82C8F5",
  brandSoft: "#153B59",
  gold: "#F0C45E",
  goldSoft: "#3D3420",
  success: "#42C17D",
  danger: "#F06B6B",
  dangerSoft: "#402323",
  white: "#FFFFFF",
  shadow: "rgba(0, 0, 0, 0.34)",
} as const;

type Palette = typeof lightPalette;
export const palette: Palette = new Proxy({} as Palette, {
  get(_target, property: keyof Palette) {
    return (Appearance.getColorScheme() === "dark" ? darkPalette : lightPalette)[property];
  },
  ownKeys() { return Reflect.ownKeys(lightPalette); },
  getOwnPropertyDescriptor() { return { enumerable: true, configurable: true }; },
});

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, huge: 36 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 } as const;
export const type = { hero:32, title:25, heading:18, body:15, caption:12, micro:10 } as const;


// Premium Mamnoon identity for secondary flows. Deliberately separate from
// the legacy palette so the protected customer home layout/colors stay intact.
export const premiumPalette = {
  forest: "#075A9A",
  emerald: "#1687D4",
  emeraldBright: "#39A9F5",
  emeraldSoft: "#E8F5FF",
  gold: "#D9A441",
  goldSoft: "#F8F0D9",
  ink: "#17324D",
  muted: "#647C91",
  canvas: "#F4FAFF",
  surface: "#FFFFFF",
  line: "#D6E8F5",
  danger: "#C93636",
  white: "#FFFFFF",
} as const;

// Semantic aliases used by existing screen components.
export const premiumScreenPalette = {
  ...lightPalette,
  ...premiumPalette,
  surfaceSoft: premiumPalette.emeraldSoft,
  canvasSolid: premiumPalette.canvas,
  brand: premiumPalette.emerald,
  brandDeep: premiumPalette.forest,
  brandGlow: premiumPalette.emeraldBright,
  brandSoft: premiumPalette.emeraldSoft,
  muted: premiumPalette.muted,
  shadow: "rgba(12, 74, 120, 0.12)",
} as const;

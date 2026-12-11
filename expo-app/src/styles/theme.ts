import { Appearance } from "react-native";

// Mamnoon shared visual system. Keep semantic token names stable so existing
// screens inherit the new identity without changing their layouts or behavior.
const lightPalette = {
  ink: "#14231B",
  muted: "#5D6B62",
  canvas: "#F5F7F6",
  pageCanvas: "transparent",
  canvasSolid: "#F5F7F6",
  surface: "#FFFFFF",
  surfaceSoft: "#EAF3ED",
  line: "#D8E5DC",
  brand: "#0B6B3A",
  brandDeep: "#07552E",
  brandGlow: "#36A66B",
  brandSoft: "#E4F2E9",
  gold: "#D9A441",
  goldSoft: "#F8F0DF",
  success: "#138A4B",
  danger: "#C93636",
  dangerSoft: "#FBEAEA",
  white: "#FFFFFF",
  shadow: "rgba(12, 54, 32, 0.10)",
} as const;

const darkPalette = {
  ink: "#F1F7F3",
  muted: "#B5C5BA",
  canvas: "#0B1510",
  pageCanvas: "transparent",
  canvasSolid: "#0B1510",
  surface: "#132219",
  surfaceSoft: "#1B3023",
  line: "#2A4332",
  brand: "#36A66B",
  brandDeep: "#138A4B",
  brandGlow: "#65C58D",
  brandSoft: "#173B27",
  gold: "#E5B65C",
  goldSoft: "#3A301D",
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
  forest: "#063B26",
  emerald: "#087A43",
  emeraldBright: "#0B9654",
  emeraldSoft: "#E6F4EC",
  gold: "#D8AD45",
  goldSoft: "#F8F0D9",
  ink: "#15251C",
  muted: "#65746A",
  canvas: "#F5F8F6",
  surface: "#FFFFFF",
  line: "#DCE7DF",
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
  shadow: "rgba(6, 59, 38, 0.12)",
} as const;

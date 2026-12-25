export type BottomNavigationLayout = {
  visible: boolean;
  mode: "hidden" | "overlay" | "flow";
  bottom: number;
  paddingBottom: number;
};

type LayoutInput = {
  pathname: string;
  selectedRole: string;
  platform: string;
  bottomInset: number;
};

const TAB_PATHS = ["/home", "/history", "/messages", "/profile"];

export function getBottomNavigationLayout({
  pathname,
  selectedRole,
  platform,
  bottomInset,
}: LayoutInput): BottomNavigationLayout {
  const visible = pathname === "/subscriptions"
    || TAB_PATHS.some((path) => pathname === path || pathname.startsWith(path + "/"));
  const providerMapActive = pathname === "/home"
    && ["driver", "large_driver", "worker"].includes(selectedRole);

  if (!visible || providerMapActive) {
    return { visible: false, mode: "hidden", bottom: 0, paddingBottom: 0 };
  }

  const safeBottom = Math.max(bottomInset, platform === "android" ? 24 : 8) + 8;
  if (pathname === "/home" && selectedRole === "customer") {
    return { visible: true, mode: "overlay", bottom: safeBottom, paddingBottom: 0 };
  }

  return { visible: true, mode: "flow", bottom: 0, paddingBottom: safeBottom };
}

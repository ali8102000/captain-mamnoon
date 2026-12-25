import { describe, expect, test } from "bun:test";
import { getBottomNavigationLayout } from "./native-bottom-navigation-layout";

describe("getBottomNavigationLayout", () => {
  test("keeps the customer home navigation overlay in its existing position", () => {
    expect(getBottomNavigationLayout({
      pathname: "/home", selectedRole: "customer", platform: "android", bottomInset: 0,
    })).toEqual({ visible: true, mode: "overlay", bottom: 32, paddingBottom: 0 });
  });

  test("reserves content space for tab screens on Android gesture and button navigation", () => {
    expect(getBottomNavigationLayout({
      pathname: "/history", selectedRole: "customer", platform: "android", bottomInset: 0,
    }).paddingBottom).toBe(32);
    expect(getBottomNavigationLayout({
      pathname: "/messages", selectedRole: "customer", platform: "android", bottomInset: 30,
    }).paddingBottom).toBe(38);
  });

  test("uses the reported iOS inset without Android fallback", () => {
    expect(getBottomNavigationLayout({
      pathname: "/profile", selectedRole: "customer", platform: "ios", bottomInset: 34,
    }).paddingBottom).toBe(42);
  });

  test("hides navigation on provider live map and unrelated routes", () => {
    expect(getBottomNavigationLayout({
      pathname: "/home", selectedRole: "driver", platform: "android", bottomInset: 24,
    }).visible).toBe(false);
    expect(getBottomNavigationLayout({
      pathname: "/auth", selectedRole: "customer", platform: "android", bottomInset: 24,
    }).visible).toBe(false);
  });

  test("shows navigation for nested tab routes and subscriptions", () => {
    expect(getBottomNavigationLayout({
      pathname: "/history/123", selectedRole: "customer", platform: "android", bottomInset: 24,
    }).mode).toBe("flow");
    expect(getBottomNavigationLayout({
      pathname: "/subscriptions", selectedRole: "customer", platform: "android", bottomInset: 24,
    }).mode).toBe("flow");
  });
});

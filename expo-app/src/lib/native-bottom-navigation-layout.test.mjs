import { describe, expect, test } from "bun:test";
import { getBottomNavigationLayout } from "./native-bottom-navigation-layout.ts";

describe("getBottomNavigationLayout", () => {
  test("keeps customer home navigation in its existing overlay position", () => {
    expect(getBottomNavigationLayout({ pathname: "/home", selectedRole: "customer", platform: "android", bottomInset: 0 }))
      .toEqual({ visible: true, mode: "overlay", bottom: 32, paddingBottom: 0 });
  });

  test("reserves content space for Android gesture and three-button navigation", () => {
    expect(getBottomNavigationLayout({ pathname: "/history", selectedRole: "customer", platform: "android", bottomInset: 0 }).paddingBottom).toBe(32);
    expect(getBottomNavigationLayout({ pathname: "/messages", selectedRole: "customer", platform: "android", bottomInset: 30 }).paddingBottom).toBe(38);
  });

  test("uses the reported iOS inset", () => {
    expect(getBottomNavigationLayout({ pathname: "/profile", selectedRole: "customer", platform: "ios", bottomInset: 34 }).paddingBottom).toBe(42);
  });

  test("hides navigation on provider live map and unrelated routes", () => {
    expect(getBottomNavigationLayout({ pathname: "/home", selectedRole: "driver", platform: "android", bottomInset: 24 }).visible).toBe(false);
    expect(getBottomNavigationLayout({ pathname: "/auth", selectedRole: "customer", platform: "android", bottomInset: 24 }).visible).toBe(false);
  });

  test("shows navigation for nested tabs and subscriptions", () => {
    expect(getBottomNavigationLayout({ pathname: "/history/123", selectedRole: "customer", platform: "android", bottomInset: 24 }).mode).toBe("flow");
    expect(getBottomNavigationLayout({ pathname: "/subscriptions", selectedRole: "customer", platform: "android", bottomInset: 24 }).mode).toBe("flow");
  });
});

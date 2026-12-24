import { afterEach, describe, expect, it, vi } from "vitest";
import { isSoundEnabled, setSoundEnabled } from "./click-sound";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("click sound preference storage", () => {
  it("defaults safely when browser storage is unavailable", () => {
    vi.stubGlobal("window", {});
    expect(isSoundEnabled()).toBe(true);
    expect(() => setSoundEnabled(false)).not.toThrow();
  });

  it("restores a disabled preference", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => "0" } });
    expect(isSoundEnabled()).toBe(false);
  });

  it("persists a preference when storage is available", () => {
    const setItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem } });
    setSoundEnabled(false);
    expect(setItem).toHaveBeenCalledWith("mumnun-sound", "0");
  });
});

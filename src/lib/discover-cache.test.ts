import { describe, it, expect } from "vitest";
import { clearDiscoverDataCache, getOrLoadDiscoverData, invalidateDiscoverData, invalidateDiscoverDataPrefix } from "./discover-cache";

describe("discovery data cache", () => {
  it("deduplicates simultaneous catalog loads and reuses the short-lived result", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await Promise.resolve();
      return [{ id: "public-catalog-item" }];
    };
    const [first, second] = await Promise.all([
      getOrLoadDiscoverData("test:discover:dedupe", loader),
      getOrLoadDiscoverData("test:discover:dedupe", loader),
    ]);
    const third = await getOrLoadDiscoverData("test:discover:dedupe", loader);
    expect(first).toEqual(second);
    expect(third).toEqual(first);
    expect(calls).toBe(1);
  });

  it("invalidates a cached category after a live admin update", async () => {
    let value = "old";
    const loader = async () => value;
    expect(await getOrLoadDiscoverData("test:discover:invalidate", loader)).toBe("old");
    value = "new";
    invalidateDiscoverData("test:discover:invalidate");
    expect(await getOrLoadDiscoverData("test:discover:invalidate", loader)).toBe("new");
  });
  it("invalidates every page under a category prefix", async () => {
    clearDiscoverDataCache();
    let value = "old";
    const loader = async () => value;
    await getOrLoadDiscoverData("test:discover:pages:page:0", loader);
    await getOrLoadDiscoverData("test:discover:pages:page:1", loader);
    value = "new";
    invalidateDiscoverDataPrefix("test:discover:pages:");
    expect(await getOrLoadDiscoverData("test:discover:pages:page:0", loader)).toBe("new");
    expect(await getOrLoadDiscoverData("test:discover:pages:page:1", loader)).toBe("new");
  });

  it("evicts least-recently-used entries when the cache reaches its bound", async () => {
    clearDiscoverDataCache();
    let firstCalls = 0;
    await getOrLoadDiscoverData("test:discover:lru:0", async () => { firstCalls += 1; return 0; });
    for (let index = 1; index <= 100; index += 1) {
      await getOrLoadDiscoverData(`test:discover:lru:${index}`, async () => index);
    }
    await getOrLoadDiscoverData("test:discover:lru:0", async () => { firstCalls += 1; return 0; });
    expect(firstCalls).toBe(2);
  });
});

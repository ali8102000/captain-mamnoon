import * as FileSystem from "expo-file-system/legacy";

type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const cacheFile = FileSystem.cacheDirectory
  ? `${FileSystem.cacheDirectory}mamnoon-discover-cache-v1.json`
  : null;

let hydration: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function remember<T>(key: string, value: T, ttlMs: number) {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

async function hydrateCache() {
  if (!cacheFile) return;
  try {
    const info = await FileSystem.getInfoAsync(cacheFile);
    if (!info.exists) return;
    const raw = await FileSystem.readAsStringAsync(cacheFile);
    const entries = JSON.parse(raw) as Array<[string, CacheEntry<unknown>]>;
    const now = Date.now();
    for (const [key, entry] of entries) {
      if (typeof key === "string" && entry && entry.expiresAt > now) {
        remember(key, entry.value, entry.expiresAt - now);
      }
    }
  } catch {
    // A corrupt or evicted cache must never prevent fresh data from loading.
  }
}

function ensureHydrated() {
  if (!hydration) hydration = hydrateCache();
  return hydration;
}

function persistCache() {
  if (!cacheFile) return;
  const snapshot = JSON.stringify(Array.from(cache.entries()));
  persistQueue = persistQueue
    .catch(() => undefined)
    .then(() => FileSystem.writeAsStringAsync(cacheFile, snapshot))
    .catch(() => undefined);
}

export async function getOrLoadDiscoverData<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 30_000,
): Promise<T> {
  await ensureHydrated();

  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    remember(key, cached.value, cached.expiresAt - Date.now());
    return cached.value as T;
  }
  if (cached) {
    cache.delete(key);
    persistCache();
  }

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = loader()
    .then((value) => {
      remember(key, value, ttlMs);
      persistCache();
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

export function invalidateDiscoverData(key: string) {
  cache.delete(key);
  persistCache();
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  persistCache();
}

export function clearDiscoverDataCache() {
  cache.clear();
  persistCache();
}

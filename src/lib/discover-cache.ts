type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function remember<T>(key: string, value: T, ttlMs: number) {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export async function getOrLoadDiscoverData<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 30_000,
): Promise<T> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    remember(key, cached.value, cached.expiresAt - Date.now());
    return cached.value as T;
  }
  if (cached) cache.delete(key);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = loader().then((value) => {
    remember(key, value, ttlMs);
    return value;
  }).finally(() => {
    if (inflight.get(key) === request) inflight.delete(key);
  });
  inflight.set(key, request);
  return request;
}

export function invalidateDiscoverData(key: string) {
  cache.delete(key);
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function clearDiscoverDataCache() {
  cache.clear();
}

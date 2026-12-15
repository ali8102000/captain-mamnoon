type CacheEntry<T> = { value: T; expiresAt: number };
const MAX_CACHE_ENTRIES = 100;
const STORAGE_PREFIX = "mamnoon:discover-cache:";
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function removePersisted(key: string) {
  try {
    storage()?.removeItem(STORAGE_PREFIX + key);
  } catch {
    // Ignore browser storage restrictions.
  }
}

function remember<T>(key: string, value: T, ttlMs: number) {
  cache.delete(key);
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
    removePersisted(oldestKey);
  }
}

function readPersisted<T>(key: string): CacheEntry<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry || typeof entry.expiresAt !== "number" || entry.expiresAt <= Date.now()) {
      removePersisted(key);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

function persist<T>(key: string, entry: CacheEntry<T>) {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Storage can be unavailable or full; the in-memory cache remains usable.
  }
}

export async function getOrLoadDiscoverData<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 30_000,
): Promise<T> {
  let cached = cache.get(key) as CacheEntry<T> | undefined;
  if (!cached) {
    cached = readPersisted<T>(key) ?? undefined;
    if (cached) remember(key, cached.value, cached.expiresAt - Date.now());
  }
  if (cached && cached.expiresAt > Date.now()) {
    remember(key, cached.value, cached.expiresAt - Date.now());
    return cached.value;
  }
  if (cached) {
    cache.delete(key);
    removePersisted(key);
  }

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = loader()
    .then((value) => {
      remember(key, value, ttlMs);
      const entry = cache.get(key) as CacheEntry<T>;
      persist(key, entry);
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
  removePersisted(key);
}

export function invalidateDiscoverDataPrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
      removePersisted(key);
    }
  }
  const store = storage();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const storageKey = store.key(index);
      if (storageKey?.startsWith(STORAGE_PREFIX + prefix)) keys.push(storageKey);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    // Ignore browser storage restrictions.
  }
}

export function clearDiscoverDataCache() {
  cache.clear();
  const store = storage();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    // Ignore browser storage restrictions.
  }
}

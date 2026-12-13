/**
 * Keeps downloaded Matrix media on this device, like Telegram does: avatars, thumbnails, stickers,
 * photos and videos alike, with no limit per file. It sits between the network and decryption in
 * matrixMedia.ts and holds exactly the bytes the homeserver sent, so encrypted media stays
 * encrypted here and is only decrypted for showing.
 *
 * The files live in the Cache API (cache `neogram-media`). An index in localStorage records each
 * file's size and when it was last shown; with it, the cache drops what has gone unseen longest
 * once it outgrows its limit, and what has gone unseen longer than the user wants media kept.
 * Without the Cache API (some web views, insecure origins) nothing is kept and every call is a no-op.
 */

const CACHE_NAME = 'neogram-media';
const INDEX_KEY = 'neogram:mediaCacheIndex:v1';
const SETTINGS_KEY = 'neogram:mediaCacheSettings:v1';
/** The address a cached file is stored under: the Cache API takes URLs as keys, nothing is fetched */
const KEY_ORIGIN = 'https://media-cache.neogram.invalid/';
/** The header that carries a file's size, so a lost index can be rebuilt from the cache itself */
const SIZE_HEADER = 'x-neogram-bytes';

const GB = 1024 ** 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type MediaCacheMaxSize = '1gb' | '5gb' | '20gb' | 'unlimited';
export type MediaCacheKeepFor = 'week' | 'month' | 'forever';

export interface MediaCacheSettings {
  maxSize: MediaCacheMaxSize;
  keepFor: MediaCacheKeepFor;
}

export const DEFAULT_MEDIA_CACHE_SETTINGS: MediaCacheSettings = { maxSize: '5gb', keepFor: 'month' };

const MAX_SIZE_BYTES: Record<MediaCacheMaxSize, number> = {
  '1gb': GB,
  '5gb': 5 * GB,
  '20gb': 20 * GB,
  unlimited: Number.POSITIVE_INFINITY,
};

const KEEP_FOR_MS: Record<MediaCacheKeepFor, number> = {
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
  forever: Number.POSITIVE_INFINITY,
};

interface IndexEntry {
  bytes: number;
  lastUsed: number;
}

export function mediaCacheAvailable(): boolean {
  return typeof caches !== 'undefined';
}

const requestFor = (key: string) => `${KEY_ORIGIN}${encodeURIComponent(key)}`;
const keyFor = (url: string) => decodeURIComponent(url.slice(KEY_ORIGIN.length));

// --- Settings -----------------------------------------------------------------------------------

export function getMediaCacheSettings(): MediaCacheSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_MEDIA_CACHE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<MediaCacheSettings>;
    return {
      maxSize: parsed.maxSize && parsed.maxSize in MAX_SIZE_BYTES ? parsed.maxSize : DEFAULT_MEDIA_CACHE_SETTINGS.maxSize,
      keepFor: parsed.keepFor && parsed.keepFor in KEEP_FOR_MS ? parsed.keepFor : DEFAULT_MEDIA_CACHE_SETTINGS.keepFor,
    };
  } catch {
    return DEFAULT_MEDIA_CACHE_SETTINGS;
  }
}

/** Saves the settings and applies them at once: a smaller limit or a shorter time drops files now */
export async function setMediaCacheSettings(settings: MediaCacheSettings): Promise<void> {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Without localStorage the settings last until the page is closed
  }
  await pruneMediaCache();
}

// --- Index --------------------------------------------------------------------------------------

let index: Map<string, IndexEntry> | null = null;
let indexReconciled = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function getIndex(): Map<string, IndexEntry> {
  if (index) return index;
  index = new Map();
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (raw) {
      for (const [key, [bytes, lastUsed]] of Object.entries(JSON.parse(raw) as Record<string, [number, number]>)) {
        index.set(key, { bytes, lastUsed });
      }
    }
  } catch {
    // A broken index is rebuilt from the cache on the next prune
  }
  return index;
}

/** Written at most every two seconds: a scroll through a chat touches many files at once */
function scheduleIndexSave(): void {
  if (saveTimer !== null) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveIndexNow();
  }, 2_000);
}

function saveIndexNow(): void {
  if (!index) return;
  const out: Record<string, [number, number]> = {};
  for (const [key, entry] of index) out[key] = [entry.bytes, entry.lastUsed];
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(out));
  } catch {
    // Out of localStorage space: the index lives on in memory and is rebuilt after a restart
  }
}

/**
 * Brings the index in line with the cache once per session: files the browser removed drop out of
 * the index, and files the index lost (cleared localStorage) come back with their stored size,
 * counted as just used.
 */
async function reconcileIndex(cache: Cache): Promise<void> {
  if (indexReconciled) return;
  indexReconciled = true;
  const idx = getIndex();
  const requests = await cache.keys();
  const present = new Set<string>();
  for (const req of requests) {
    const key = keyFor(req.url);
    present.add(key);
    if (!idx.has(key)) {
      const res = await cache.match(req);
      const bytes = Number(res?.headers.get(SIZE_HEADER)) || 0;
      idx.set(key, { bytes, lastUsed: Date.now() });
    }
  }
  for (const key of [...idx.keys()]) {
    if (!present.has(key)) idx.delete(key);
  }
  scheduleIndexSave();
}

// --- Reading and storing ------------------------------------------------------------------------

/** The stored copy of a file, if there is one; showing it counts as using it */
export async function readCachedMedia(key: string): Promise<{ bytes: ArrayBuffer; contentType: string | null } | null> {
  if (!mediaCacheAvailable()) return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(requestFor(key));
    const idx = getIndex();
    if (!res) {
      if (idx.delete(key)) scheduleIndexSave();
      return null;
    }
    const bytes = await res.arrayBuffer();
    idx.set(key, { bytes: bytes.byteLength, lastUsed: Date.now() });
    scheduleIndexSave();
    return { bytes, contentType: res.headers.get('content-type') };
  } catch {
    return null;
  }
}

/** Keeps a downloaded file, then trims the cache if it has grown past its limit */
export async function storeCachedMedia(key: string, bytes: ArrayBuffer, contentType: string | null): Promise<void> {
  if (!mediaCacheAvailable()) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      requestFor(key),
      new Response(bytes, {
        headers: {
          'content-type': contentType || 'application/octet-stream',
          [SIZE_HEADER]: String(bytes.byteLength),
        },
      }),
    );
    getIndex().set(key, { bytes: bytes.byteLength, lastUsed: Date.now() });
    scheduleIndexSave();
    await pruneMediaCache();
  } catch {
    // Out of space or the cache is unavailable: the file is simply not kept
  }
}

// --- Limits ---------------------------------------------------------------------------------------

/**
 * The most the cache may hold: the chosen maximum, but never more than the room the browser gives
 * this site, less what everything else of Neogram already uses there (the synced messages, the
 * encryption keys), with a tenth to spare.
 */
async function effectiveLimit(settings: MediaCacheSettings, cachedBytes: number): Promise<number> {
  const chosen = MAX_SIZE_BYTES[settings.maxSize];
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.quota && estimate.usage !== undefined) {
      const otherUsage = Math.max(0, estimate.usage - cachedBytes);
      return Math.min(chosen, Math.max(0, (estimate.quota - otherUsage) * 0.9));
    }
  } catch {
    // No estimate: the chosen maximum alone
  }
  return chosen;
}

let pruning: Promise<void> | null = null;
let pruneAgain = false;

/**
 * Drops files unseen for longer than the user keeps media, then, while the cache is over its limit,
 * the files unseen the longest, down to nine tenths of the limit so not every new file trims again.
 */
export async function pruneMediaCache(): Promise<void> {
  if (!mediaCacheAvailable()) return;
  if (pruning) {
    pruneAgain = true;
    return pruning;
  }
  pruning = (async () => {
    do {
      pruneAgain = false;
      try {
        const cache = await caches.open(CACHE_NAME);
        await reconcileIndex(cache);
        const idx = getIndex();
        const settings = getMediaCacheSettings();
        const oldestAllowed = Date.now() - KEEP_FOR_MS[settings.keepFor];
        const drop = async (key: string) => {
          idx.delete(key);
          await cache.delete(requestFor(key));
        };

        for (const [key, entry] of [...idx]) {
          if (entry.lastUsed < oldestAllowed) await drop(key);
        }

        let total = 0;
        for (const entry of idx.values()) total += entry.bytes;
        const limit = await effectiveLimit(settings, total);
        if (total > limit) {
          const target = limit * 0.9;
          const byAge = [...idx].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
          for (const [key, entry] of byAge) {
            if (total <= target) break;
            await drop(key);
            total -= entry.bytes;
          }
        }
        scheduleIndexSave();
      } catch {
        // The cache could not be opened; nothing to trim
      }
    } while (pruneAgain);
  })().finally(() => {
    pruning = null;
  });
  return pruning;
}

// --- Usage and clearing ---------------------------------------------------------------------------

export interface MediaCacheUsage {
  /** What the media cache holds */
  bytes: number;
  files: number;
  /** Room the browser still gives this site, if it says */
  freeBytes?: number;
}

export async function getMediaCacheUsage(): Promise<MediaCacheUsage> {
  if (mediaCacheAvailable()) {
    try {
      // Only measured if it exists: opening it would create it again right after "Clear cache"
      const exists = typeof caches.has === 'function' ? await caches.has(CACHE_NAME) : true;
      if (exists) await reconcileIndex(await caches.open(CACHE_NAME));
    } catch {
      // Report what the index knows
    }
  }
  let bytes = 0;
  const idx = getIndex();
  for (const entry of idx.values()) bytes += entry.bytes;
  let freeBytes: number | undefined;
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.quota && estimate.usage !== undefined) freeBytes = Math.max(0, estimate.quota - estimate.usage);
  } catch {
    // Unknown
  }
  return { bytes, files: idx.size, freeBytes };
}

/** Deletes every kept file: from "Clear cache" and when signing out */
export async function clearMediaCacheStorage(): Promise<void> {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  index = new Map();
  indexReconciled = false;
  try {
    localStorage.removeItem(INDEX_KEY);
  } catch {
    // Nothing kept there
  }
  if (!mediaCacheAvailable()) return;
  try {
    await caches.delete(CACHE_NAME);
  } catch {
    // Already gone or unavailable
  }
}

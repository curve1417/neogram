// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom has no Cache API: a stand-in that keeps responses in a Map per cache name
class FakeCache {
  entries = new Map<string, Response>();
  async put(req: string, res: Response) {
    this.entries.set(req, res);
  }
  async match(req: string | Request) {
    const res = this.entries.get(typeof req === 'string' ? req : req.url);
    return res?.clone();
  }
  async delete(req: string) {
    return this.entries.delete(req);
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }) as Request);
  }
}

const cacheStorage = new Map<string, FakeCache>();
const fakeCaches = {
  open: async (name: string) => {
    if (!cacheStorage.has(name)) cacheStorage.set(name, new FakeCache());
    return cacheStorage.get(name)!;
  },
  delete: async (name: string) => cacheStorage.delete(name),
};

let quota = 100 * 1024 ** 3;
let otherUsage = 0;

const bytes = (n: number) => new Uint8Array(n).buffer;
const GB = 1024 ** 3;

async function loadModule() {
  vi.resetModules();
  return import('./mediaCache');
}

beforeEach(() => {
  cacheStorage.clear();
  localStorage.clear();
  quota = 100 * GB;
  otherUsage = 0;
  vi.stubGlobal('caches', fakeCaches);
  vi.stubGlobal('navigator', {
    ...navigator,
    storage: {
      estimate: async () => {
        let cached = 0;
        for (const cache of cacheStorage.values()) {
          for (const res of cache.entries.values()) cached += Number(res.headers.get('x-neogram-bytes'));
        }
        return { quota, usage: otherUsage + cached };
      },
    },
  });
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('media cache', () => {
  it('keeps a file and hands back the same bytes, with no limit per file', async () => {
    const cache = await loadModule();
    await cache.storeCachedMedia('mxc://a/big|full', bytes(3 * 1024 * 1024), 'video/mp4');

    const hit = await cache.readCachedMedia('mxc://a/big|full');
    expect(hit?.bytes.byteLength).toBe(3 * 1024 * 1024);
    expect(hit?.contentType).toBe('video/mp4');
    expect(await cache.readCachedMedia('mxc://a/other|full')).toBeNull();
  });

  it('removes media unseen for longer than the user keeps it', async () => {
    const cache = await loadModule();
    await cache.setMediaCacheSettings({ maxSize: 'unlimited', keepFor: 'week' });
    await cache.storeCachedMedia('stale|thumb', bytes(10), 'image/jpeg');
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    await cache.storeCachedMedia('recent|thumb', bytes(10), 'image/jpeg');

    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    await cache.pruneMediaCache();

    expect(await cache.readCachedMedia('stale|thumb')).toBeNull();
    expect(await cache.readCachedMedia('recent|thumb')).not.toBeNull();
  });

  it('never grows past the room the device has free', async () => {
    const cache = await loadModule();
    await cache.setMediaCacheSettings({ maxSize: 'unlimited', keepFor: 'forever' });
    // 1 MB of quota with 0.5 MB used by the rest of Neogram leaves about 0.45 MB for media
    quota = 1024 * 1024;
    otherUsage = 512 * 1024;
    for (const key of ['a', 'b', 'c', 'd']) {
      await cache.storeCachedMedia(`${key}|full`, bytes(200 * 1024), null);
      vi.advanceTimersByTime(1_000);
    }

    const usage = await cache.getMediaCacheUsage();
    expect(usage.bytes).toBeLessThanOrEqual(0.45 * 1024 * 1024);
    // The newest files are the ones kept
    expect(await cache.readCachedMedia('d|full')).not.toBeNull();
    expect(await cache.readCachedMedia('a|full')).toBeNull();
  });

  it('drops the least recently seen first when over the chosen size', async () => {
    const cache = await loadModule();
    await cache.setMediaCacheSettings({ maxSize: '1gb', keepFor: 'forever' });
    // A tiny quota stands in for the chosen limit: three 300 KB files where about 700 KB fit
    quota = 800 * 1024;
    const store = async (key: string) => {
      await cache.storeCachedMedia(key, bytes(300 * 1024), null);
      vi.advanceTimersByTime(1_000);
    };
    await store('first|full');
    await store('second|full');
    await cache.readCachedMedia('first|full'); // looked at again, so "second" is now the oldest
    vi.advanceTimersByTime(1_000);
    await store('third|full');

    expect(await cache.readCachedMedia('second|full')).toBeNull();
    expect(await cache.readCachedMedia('first|full')).not.toBeNull();
    expect(await cache.readCachedMedia('third|full')).not.toBeNull();
  });

  it('empties everything on "Clear cache" and when signing out', async () => {
    const cache = await loadModule();
    await cache.storeCachedMedia('one|full', bytes(10), null);
    await cache.storeCachedMedia('two|thumb', bytes(10), null);
    await cache.clearMediaCacheStorage();

    // Checked first: reading below opens the (then empty) cache again
    expect(cacheStorage.has('neogram-media')).toBe(false);
    expect((await cache.getMediaCacheUsage()).files).toBe(0);
    expect(await cache.readCachedMedia('one|full')).toBeNull();
  });

  it('rebuilds a lost index from the cache, sizes included', async () => {
    const first = await loadModule();
    await first.storeCachedMedia('kept|full', bytes(1234), null);
    localStorage.clear();

    const second = await loadModule();
    const usage = await second.getMediaCacheUsage();
    expect(usage.files).toBe(1);
    expect(usage.bytes).toBe(1234);
  });
});

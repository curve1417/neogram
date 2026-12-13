import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMediaCache,
  downloadMatrixMedia,
  downloadMatrixMediaBytes,
  encryptMatrixAttachment,
  parseMxcUri,
} from './matrixMedia';

const PARAMS = {
  baseUrl: 'https://matrix.example.org',
  accessToken: 'secret-token',
  mxcUrl: 'mxc://cdn.example.org/AbC_123',
  mimeType: 'image/png',
};

const png = () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'content-type': 'image/png' } });

/** Answers each candidate URL in turn: a 404 makes the download try the next endpoint */
function stubFetch(statuses: number[]): string[] {
  const calls: string[] = [];
  let n = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(url);
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
      const status = statuses[Math.min(n++, statuses.length - 1)];
      return status === 404 ? new Response(null, { status: 404 }) : png();
    }),
  );
  return calls;
}

describe('parseMxcUri', () => {
  it('splits a Matrix content URI into server and media ID', () => {
    expect(parseMxcUri('mxc://cdn.example.org/AbC_123')).toEqual({
      serverName: 'cdn.example.org',
      mediaId: 'AbC_123',
    });
  });

  it('rejects anything that is not an mxc URI', () => {
    expect(parseMxcUri('https://cdn.example.org/AbC')).toBeNull();
    expect(parseMxcUri('mxc://no-media-id')).toBeNull();
    expect(parseMxcUri('mxc://')).toBeNull();
  });
});

describe('downloadMatrixMedia', () => {
  beforeEach(clearMediaCache);
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('always sends the access token, so media works on homeservers that block anonymous access', async () => {
    const calls = stubFetch([200]);
    const url = await downloadMatrixMedia(PARAMS);
    expect(url).toMatch(/^blob:/);
    expect(calls).toEqual([
      'https://matrix.example.org/_matrix/client/v1/media/download/cdn.example.org/AbC_123',
    ]);
  });

  it('falls back to the older v3 endpoint when the authenticated one is missing', async () => {
    const calls = stubFetch([404, 200]);
    await downloadMatrixMedia(PARAMS);
    expect(calls).toEqual([
      'https://matrix.example.org/_matrix/client/v1/media/download/cdn.example.org/AbC_123',
      'https://matrix.example.org/_matrix/media/v3/download/cdn.example.org/AbC_123',
    ]);
  });

  it('downloads a URI once and reuses the blob afterwards', async () => {
    const calls = stubFetch([200, 200]);
    const first = await downloadMatrixMedia(PARAMS);
    const second = await downloadMatrixMedia(PARAMS);
    expect(second).toBe(first);
    expect(calls).toHaveLength(1);
  });

  it('fails with the last HTTP status when every endpoint fails', async () => {
    stubFetch([404, 404]);
    await expect(downloadMatrixMedia(PARAMS)).rejects.toThrow('Media download failed (HTTP 404)');
  });

  it('passes non-mxc URLs through untouched', async () => {
    const calls = stubFetch([200]);
    expect(await downloadMatrixMedia({ ...PARAMS, mxcUrl: 'blob:already-local' })).toBe('blob:already-local');
    expect(calls).toHaveLength(0);
  });
});

describe('downloadMatrixMedia with the media cache on the device', () => {
  // A Cache API stand-in (the test environment has none), kept across "restarts" of the app
  const stored = new Map<string, Response>();
  const fakeCache = {
    put: async (req: string, res: Response) => void stored.set(req, res),
    match: async (req: string) => stored.get(req)?.clone(),
    delete: async (req: string) => stored.delete(req),
    keys: async () => [...stored.keys()].map((url) => ({ url }) as Request),
  };

  beforeEach(() => {
    stored.clear();
    clearMediaCache();
    vi.stubGlobal('caches', { open: async () => fakeCache, delete: async () => true });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps encrypted media as the encrypted bytes and shows it after a restart without the network', async () => {
    const plaintext = new TextEncoder().encode('a secret holiday photo');
    const { ciphertext, encryptedFile } = await encryptMatrixAttachment(plaintext.buffer);
    const serverBytes = new Uint8Array(await ciphertext.arrayBuffer());
    vi.stubGlobal('fetch', vi.fn(async () => new Response(serverBytes)));
    const params = { ...PARAMS, encryptedFile: { ...encryptedFile, url: PARAMS.mxcUrl }, mimeType: 'image/jpeg' };

    await downloadMatrixMedia(params);
    // Storing happens alongside showing; let it finish
    await vi.waitFor(() => expect(stored.size).toBe(1));
    const kept = new Uint8Array(await [...stored.values()][0].clone().arrayBuffer());
    expect(kept).toEqual(serverBytes);
    expect(new TextDecoder().decode(kept)).not.toContain('secret');

    // A restart: the in-memory blobs are gone and the network is down, the cache still answers,
    // and its bytes decrypt to the photo
    clearMediaCache();
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    });
    vi.stubGlobal('fetch', offline);
    expect((await downloadMatrixMedia(params)).startsWith('blob:')).toBe(true);
    const { bytes } = await downloadMatrixMediaBytes(params);
    expect(new TextDecoder().decode(bytes)).toBe('a secret holiday photo');
    expect(offline).not.toHaveBeenCalled();
  });
});

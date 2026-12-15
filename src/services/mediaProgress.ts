/**
 * How far the download of a media file has come, so a video can show "12 of 48 MB" while it loads
 * instead of a bare spinner. Keyed by the file's `mxc://` address, which the downloader in
 * src/services/matrixMedia.ts and the views showing the file both know.
 */
export interface MediaProgress {
  loaded: number;
  /** From the response's Content-Length; missing when the server sends none */
  total?: number;
}

type Listener = (progress: MediaProgress) => void;

const listeners = new Map<string, Set<Listener>>();
const latest = new Map<string, MediaProgress>();

export function subscribeMediaProgress(mxcUrl: string, listener: Listener): () => void {
  let set = listeners.get(mxcUrl);
  if (!set) {
    set = new Set();
    listeners.set(mxcUrl, set);
  }
  set.add(listener);
  // A view that opens while the download is already running starts from where it is
  const now = latest.get(mxcUrl);
  if (now) listener(now);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(mxcUrl);
  };
}

export function reportMediaProgress(mxcUrl: string, progress: MediaProgress): void {
  latest.set(mxcUrl, progress);
  for (const listener of listeners.get(mxcUrl) ?? []) listener(progress);
}

export function endMediaProgress(mxcUrl: string): void {
  latest.delete(mxcUrl);
}

/** Reports at most this often (ms), so a fast download does not re-render a view for every chunk */
const REPORT_EVERY_MS = 100;

/**
 * The response's body as one buffer, like `res.arrayBuffer()`, but read chunk by chunk with
 * `onProgress` told how far it has come.
 */
export async function readBodyWithProgress(
  res: Response,
  onProgress: (progress: MediaProgress) => void,
  now: () => number = () => performance.now()
): Promise<ArrayBuffer> {
  const header = Number(res.headers.get('content-length'));
  const total = Number.isFinite(header) && header > 0 ? header : undefined;
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress({ loaded: buf.byteLength, total: total ?? buf.byteLength });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastReport = -Infinity;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const t = now();
    if (t - lastReport >= REPORT_EVERY_MS) {
      lastReport = t;
      onProgress({ loaded, total });
    }
  }
  onProgress({ loaded, total: total ?? loaded });

  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

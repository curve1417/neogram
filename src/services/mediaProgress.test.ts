import { describe, expect, it } from 'vitest';
import {
  endMediaProgress,
  readBodyWithProgress,
  reportMediaProgress,
  subscribeMediaProgress,
  type MediaProgress,
} from './mediaProgress';

function streamedResponse(chunks: number[], contentLength?: number) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((size, i) => controller.enqueue(new Uint8Array(size).fill(i + 1)));
      controller.close();
    },
  });
  const headers = contentLength ? { 'content-length': String(contentLength) } : undefined;
  return new Response(body, { headers });
}

describe('readBodyWithProgress', () => {
  it('returns the whole body and reports how much of it has arrived', async () => {
    const reports: MediaProgress[] = [];
    let clock = 0;
    const buf = await readBodyWithProgress(
      streamedResponse([3, 4, 5], 12),
      (p) => reports.push(p),
      () => (clock += 200)
    );

    expect([...new Uint8Array(buf)]).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    expect(reports.map((r) => r.loaded)).toEqual([3, 7, 12, 12]);
    expect(reports.every((r) => r.total === 12)).toBe(true);
  });

  it('reports less often than every chunk when they come fast', async () => {
    const reports: MediaProgress[] = [];
    await readBodyWithProgress(streamedResponse([1, 1, 1, 1], 4), (p) => reports.push(p), () => 0);
    // The first chunk, then the end
    expect(reports.map((r) => r.loaded)).toEqual([1, 4]);
  });

  it('takes the size it read as the total when the server sends no Content-Length', async () => {
    const reports: MediaProgress[] = [];
    await readBodyWithProgress(streamedResponse([2, 2]), (p) => reports.push(p), () => 0);
    expect(reports[0].total).toBeUndefined();
    expect(reports.at(-1)).toEqual({ loaded: 4, total: 4 });
  });
});

describe('subscribeMediaProgress', () => {
  it('gives a late subscriber the progress so far, and stops after unsubscribing', () => {
    const mxc = 'mxc://example.org/video';
    reportMediaProgress(mxc, { loaded: 10, total: 100 });
    const seen: number[] = [];
    const unsubscribe = subscribeMediaProgress(mxc, (p) => seen.push(p.loaded));
    reportMediaProgress(mxc, { loaded: 50, total: 100 });
    unsubscribe();
    reportMediaProgress(mxc, { loaded: 90, total: 100 });
    endMediaProgress(mxc);

    expect(seen).toEqual([10, 50]);
  });
});

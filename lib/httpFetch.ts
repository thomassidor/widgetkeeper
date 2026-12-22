import nodeFetch from 'node-fetch';

/**
 * Every address the app reads itself goes through this, never Node's own `fetch`: that one's first request takes 9-14 MB
 * of the app's memory for good (undici, with an HTTP parser in WebAssembly; measured on Node 22.24, 2026-12-22), a tenth
 * of what the Homey allows. node-fetch, which homey-api has loaded anyway, takes about 1 MB. For the same reason nothing
 * here may touch the globals `Headers`, `Response`, `Request`, `FormData` or `WebSocket`, or import `node:http`: each
 * loads undici (`builtinFetch` in Diagnostics' `memory.runtime` says whether something did; `lib/homeyApi.ts`).
 */
export type HttpFetch = (url: string, init: HttpInit) => Promise<HttpResponse>;

export type HttpInit = {
  headers?: Record<string, string>,
  /** `follow` (the default) may take `Authorization` along to another port or a subdomain: `fetchAddress()` follows by hand. */
  redirect?: 'follow' | 'manual',
  /** Every request has a time limit: `AbortSignal.timeout()`, which also ends an answer nobody reads. */
  signal: AbortSignal,
};

/** What the app uses of a response; a web `Response`, as the tests give, fits too. */
export type HttpResponse = {
  readonly ok: boolean,
  readonly status: number,
  readonly headers: { get(name: string): string | null },
  /** A Node stream (a web one in the tests): read it with `chunksOf()` or `readCapped()`, or `discard()` it. */
  readonly body: unknown,
  text(): Promise<string>,
};

export const httpFetch: HttpFetch = async (url, { headers, redirect = 'follow', signal }) => {
  const stop = new AbortController();
  const abort = () => stop.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  const done = () => signal.removeEventListener('abort', abort);
  try {
    const res = await nodeFetch(url, { headers, redirect, signal: stop.signal as any });
    // One left half read (too large, only its headers wanted) lets go of its connection, which node-fetch would keep.
    res.body.once('close', () => {
      done();
      if (!(res.body as unknown as { readableEnded: boolean }).readableEnded) abort();
    });
    const answer: HttpResponse = {
      ok: res.ok, status: res.status, headers: res.headers, body: res.body,
      // Not node-fetch's own, whose errors say the address.
      text: async () => {
        const chunks: Uint8Array[] = [];
        for await (const chunk of chunksOf(answer)) chunks.push(chunk);
        return new TextDecoder().decode(Buffer.concat(chunks));
      },
    };
    return answer;
  } catch (err) {
    done();
    throw problem(err, signal.aborted);
  }
};

/** node-fetch's error without its text, which holds the whole address: these end up in the log and so in Diagnostics. */
function problem(err: unknown, timedOut: boolean): Error {
  if (timedOut) return Object.assign(new Error('Timed out'), { name: 'TimeoutError' });
  const given = (err as { code?: unknown } | null)?.code;
  const code = typeof given === 'string' && /^[A-Z][A-Z0-9_]*$/.test(given) ? given : null;
  return Object.assign(new Error(code ? `Could not connect (${code})` : 'Could not connect'), code ? { code } : {});
}

/** A response's bytes as they come in; leaving the loop ends the response. */
export async function* chunksOf(res: HttpResponse): AsyncGenerator<Uint8Array> {
  try {
    yield* (res.body ?? []) as AsyncIterable<Uint8Array>;
  } catch (err) {
    // The time was up halfway through (node-fetch: "The user aborted a request").
    throw (err as Error)?.name === 'AbortError' ? problem(err, true) : err;
  }
}

/** A response's bytes, or null for one over `max`, which is read no further (leaving the loop ends the stream). */
export async function readCapped(res: HttpResponse, max: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of chunksOf(res)) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Ends a response whose body isn't wanted. */
export function discard(res: HttpResponse) {
  const body = res.body as { destroy?: () => void, cancel?: () => Promise<void> } | null;
  if (body?.destroy) body.destroy();
  else body?.cancel?.().catch(() => {});
}

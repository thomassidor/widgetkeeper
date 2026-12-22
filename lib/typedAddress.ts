import { discard, httpFetch, type HttpFetch, type HttpResponse } from './httpFetch.js';

/**
 * The addresses someone typed that the app fetches itself: a popup's picture, a JSON feed, a calendar, the page the
 * frame check looks at. One may hold a user and password (`http://user:password@192.168.1.5/…`, an IP camera's usual
 * form): they go in a header here, and why a fetch failed is said by `fetchProblem()`, never by an error's own message,
 * which may hold the address and ends up in the log and so in Diagnostics.
 */

/** Statuses fetch itself follows. */
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** How many redirects are followed by hand. */
const MAX_REDIRECTS = 10;

/** An address without its user and password, and those as an `Authorization` header (null without them). Throws for no address. */
export function splitAddress(address: string | URL): { url: string, auth: string | null } {
  const u = new URL(address);
  if (!u.username && !u.password) return { url: u.href, auth: null };
  const auth = `Basic ${Buffer.from(`${decoded(u.username)}:${decoded(u.password)}`).toString('base64')}`;
  u.username = '';
  u.password = '';
  return { url: u.href, auth };
}

/** A part of an address without its percent-encoding (`p%40ss` → `p@ss`), as it is when that's broken. */
function decoded(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

/**
 * Whether what was given for one address (a feed's secret headers) may go to another: the same origin, or its https
 * from http (both on their usual ports), where many sites redirect.
 */
export function sameSite(from: string, to: string): boolean {
  const a = new URL(from), b = new URL(to);
  return a.origin === b.origin || (a.protocol === 'http:' && b.protocol === 'https:' && a.host === b.host && !a.port);
}

/** Headers as one object, a later one replacing an earlier one of the same name in any case. */
function merged(...lists: [string, string][][]): Record<string, string> {
  const out = new Map<string, [string, string]>();
  for (const [name, value] of lists.flat()) out.set(name.toLowerCase(), [name, value]);
  return Object.fromEntries(out.values());
}

export type AddressRequest = {
  headers?: Record<string, string>,
  /** Headers for this site only: a redirect to another one (`sameSite()`) goes on without them. */
  secret?: [string, string][],
  signal: AbortSignal,
};

/**
 * Fetches a typed address, its user and password as `Authorization` (a `secret` one goes before them). With either, the
 * redirects are followed here: node-fetch would take `Authorization` along to another port or a subdomain, and the
 * `secret` headers anywhere.
 */
export async function fetchAddress(address: string | URL, { headers = {}, secret = [], signal }: AddressRequest, get: HttpFetch = httpFetch): Promise<HttpResponse> {
  let { url, auth } = splitAddress(address);
  const all = () => merged(Object.entries(headers), auth ? [['Authorization', auth]] : [], secret);
  if (!secret.length && !auth) return get(url, { headers: all(), redirect: 'follow', signal });
  for (let followed = 0; ; followed++) {
    const res = await get(url, { headers: all(), redirect: 'manual', signal });
    const location = REDIRECTS.has(res.status) ? res.headers.get('location') : null;
    if (location === null) return res;
    discard(res);
    if (followed >= MAX_REDIRECTS) throw Object.assign(new Error('Too many redirects'), { code: 'TOO_MANY_REDIRECTS' });
    const next = splitAddress(new URL(location, url));
    if (!/^https?:/.test(next.url)) throw Object.assign(new Error('Redirected to no http(s) address'), { code: 'BAD_REDIRECT' });
    if (!sameSite(url, next.url)) { secret = []; auth = null; }
    if (next.auth) auth = next.auth;
    url = next.url;
  }
}

/** Why a fetch failed, safe to log: `Timed out`, or `Could not connect` with the system's code (`ECONNREFUSED`) when there is one. */
export function fetchProblem(err: unknown): string {
  const e = err as { name?: unknown, code?: unknown, cause?: { code?: unknown } } | null;
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'Timed out';
  const code = [e?.code, e?.cause?.code].find(c => typeof c === 'string' && /^[A-Z][A-Z0-9_]*$/.test(c));
  return code ? `Could not connect (${code})` : 'Could not connect';
}

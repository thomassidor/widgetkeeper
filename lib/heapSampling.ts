import { Session } from 'node:inspector';

/**
 * Where the app's heap comes from, for Diagnostics (`npm run diagnostics -- --heap-sampling on`, then `--memory`):
 * V8's sampling heap profiler, started when the app starts with the app setting `heapSampling` on. It notes the call
 * stack of about one allocation per 32 kB and keeps those whose objects are still alive, so the profile says which
 * code made what the heap holds now. Cheap enough to leave on for a day, unlike a heap snapshot, which needs the heap
 * over again while it's written: on a Homey where the app runs near its memory limit that would restart it
 * (2026-12-16). What was allocated before the app's `onInit()` (Node, Homey's SDK, the manifest) isn't in it.
 */
export const HEAP_SAMPLING_SETTING = 'heapSampling';
const INTERVAL = 32768;

type ProfileNode = { callFrame: { functionName: string, url: string, lineNumber: number }, selfSize: number, children?: ProfileNode[] };
type Frame = ProfileNode['callFrame'];

let session: Session | null = null;
let startedAt = 0;

/** Starts sampling; false where the inspector isn't there. Once per process. */
export function startHeapSampling(): boolean {
  if (session) return true;
  try {
    const s = new Session();
    s.connect();
    s.post('HeapProfiler.startSampling', { samplingInterval: INTERVAL });
    session = s;
    startedAt = Date.now();
    return true;
  } catch {
    return false;
  }
}

export function stopHeapSampling() {
  try {
    session?.post('HeapProfiler.stopSampling');
    session?.disconnect();
  } catch { /* gone already */ }
  session = null;
}

/** `node_modules/<package>` of a script, `app` for the app's own, `node` for Node's and `(native)` without a script. */
export function packageOf(url: string): string {
  if (!url) return '(native)';
  if (url.startsWith('node:')) return 'node';
  const at = url.lastIndexOf('/node_modules/');
  if (at < 0) return 'app';
  const [first, second] = url.slice(at + 14).split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
}

/** A script's address without the folders above the app's or the package's. */
function shortUrl(url: string): string {
  const at = url.lastIndexOf('/node_modules/');
  if (at >= 0) return url.slice(at + 14);
  const own = /\/((?:lib|widgets)\/.*)$/.exec(url);
  return own ? own[1] : url.replace(/^.*\//, '');
}

const site = (f: Frame) => `${f.functionName || '(anonymous)'} ${shortUrl(f.url)}:${f.lineNumber + 1}`;

/**
 * A profile's live bytes four ways: by the package that allocated them (`byPackage`), by the nearest function of the
 * app's own on the stack (`byAppFunction`: a `JSON.parse` or a homey-api call counts for the service that asked), by
 * the app's script (`byAppFile`) and by the allocating function itself (`bySite`). In MB, the largest first.
 */
export function summarize(head: ProfileNode, top = 40) {
  const byPackage = new Map<string, number>();
  const byAppFunction = new Map<string, number>();
  const byAppFile = new Map<string, number>();
  const bySite = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, size: number) => map.set(key, (map.get(key) ?? 0) + size);
  let total = 0;
  const walk = (node: ProfileNode, own: Frame | null) => {
    const f = node.callFrame;
    const mine = packageOf(f.url) === 'app' ? f : own;
    if (node.selfSize) {
      total += node.selfSize;
      add(byPackage, packageOf(f.url), node.selfSize);
      add(bySite, site(f), node.selfSize);
      add(byAppFunction, mine ? site(mine) : '(none of the app\'s on the stack)', node.selfSize);
      add(byAppFile, mine ? shortUrl(mine.url) : '(none of the app\'s on the stack)', node.selfSize);
    }
    for (const child of node.children ?? []) walk(child, mine);
  };
  walk(head, null);
  const mb = (bytes: number) => Math.round(bytes / 1e4) / 100;
  const list = (map: Map<string, number>) => Object.fromEntries([...map].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => [k, mb(v)]));
  return { totalMb: mb(total), byPackage: list(byPackage), byAppFile: list(byAppFile), byAppFunction: list(byAppFunction), bySite: list(bySite) };
}

/** The profile so far, summarized; a string when sampling isn't on or can't be read. */
export function heapSample(): Promise<Record<string, unknown> | string> {
  const s = session;
  if (!s) return Promise.resolve(`off (the app setting ${HEAP_SAMPLING_SETTING}, read when the app starts)`);
  return new Promise((resolve) => {
    s.post('HeapProfiler.getSamplingProfile', (err: Error | null, res: any) => {
      if (err || !res?.profile?.head) resolve(String(err ?? 'no profile'));
      else resolve({ sampledMinutes: Math.round((Date.now() - startedAt) / 6e4), ...summarize(res.profile.head) });
    });
  });
}

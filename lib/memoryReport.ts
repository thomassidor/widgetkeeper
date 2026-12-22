import { getHeapCodeStatistics, getHeapSpaceStatistics, getHeapStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import type Homey from 'homey';
import DeviceTracker from './DeviceTracker.js';
import { getAppApi } from './appApi.js';
import { heapSample } from './heapSampling.js';

type AppHomey = Homey.App['homey'];

const mb = (bytes: number) => Math.round(bytes / 1e5) / 10;

/**
 * V8's figures in MB. Not `process.memoryUsage()`: on the Homey it throws (`uv_resident_set_memory`, no `/proc` for the
 * app, 2026-12-15); Homey's own figure is `apps.getAppUsage()`'s `mem.pss`.
 */
function processMemory() {
  const h = getHeapStatistics();
  return {
    heapTotal: mb(h.total_heap_size), heapUsed: mb(h.used_heap_size), heapLimit: mb(h.heap_size_limit),
    external: mb(h.external_memory), malloced: mb(h.malloced_memory),
  };
}

/**
 * What the process runs on, for the memory outside the JS heap: under Docker on a PC (musl, ICU in the binary) the
 * same app had ~8 MB of its own there, on the Homey ~40 MB (2026-12-17), and the C library's allocator or ICU's data
 * loaded from a file are the usual reasons. Each part by itself, as `process.memoryUsage()` throws on the Homey.
 */
function runtime(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const part = (name: string, read: () => unknown) => {
    try { out[name] = read(); } catch (err) { out[name] = String(err); }
  };
  part('arch', () => `${process.platform} ${process.arch}`);
  part('versions', () => (({ node, v8, icu, unicode, uv, openssl }) => ({ node, v8, icu, unicode, uv, openssl }))(process.versions as Record<string, string>));
  part('icu', () => (({ icu_small, icu_data_in, icu_path, node_shared }) => ({ icu_small, icu_data_in, icu_path, node_shared }))((process.config?.variables ?? {}) as Record<string, unknown>));
  part('execArgv', () => process.execArgv);
  part('nodeOptions', () => process.env.NODE_OPTIONS ?? null);
  part('mallocEnv', () => Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MALLOC_|LD_PRELOAD|UV_THREADPOOL)/.test(k))));
  // Whether anything loaded Node's own fetch (undici, 9-14 MB once used), which the app keeps out: `lib/httpFetch.ts`.
  part('builtinFetch', () => (process as unknown as { moduleLoadList: string[] }).moduleLoadList.some(m => m.endsWith('internal/deps/undici/undici')));
  part('report', () => {
    // Without the open sockets: Node looks up each address's host name, holding the whole app up while the DNS is slow.
    (process.report as any).excludeNetwork = true;
    const r = (process.report as any).getReport();
    const h = r.header ?? {};
    return {
      glibc: h.glibcVersionRuntime ?? null,
      osRelease: h.osRelease ?? null,
      cpus: Array.isArray(h.cpus) ? h.cpus.length : null,
      threads: h.threadId ?? null,
      resourceUsage: r.resourceUsage ?? null,
      heap: r.javascriptHeap ? { totalMemory: r.javascriptHeap.totalMemory, committed: r.javascriptHeap.totalCommittedMemory, used: r.javascriptHeap.usedMemory } : null,
      libuvHandles: Array.isArray(r.libuv) ? r.libuv.length : null,
      sharedObjects: r.sharedObjects ?? null,
    };
  });
  return out;
}

/**
 * A full garbage collection, for the report's `afterGc`: what's still held, not garbage V8 hasn't collected yet.
 * Node runs without `--expose-gc`, so the flag is set now and `gc` taken from a fresh context.
 */
function collect(): boolean {
  try {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as (() => void) | undefined;
    if (typeof gc !== 'function') return false;
    gc();
    return true;
  } catch {
    return false;
  }
}

/** How many items each homey-api manager keeps (its `__cache`, filled once its realtime is connected). */
async function apiCaches(homey: AppHomey) {
  const out: Record<string, { connected: boolean, items: Record<string, number> }> = {};
  try {
    const api = await getAppApi(homey) as any;
    for (const [name, manager] of Object.entries<any>(api.__managers ?? {})) {
      const items: Record<string, number> = {};
      for (const [kind, cache] of Object.entries<any>(manager?.__cache ?? {})) {
        const n = cache && typeof cache === 'object' ? Object.keys(cache).length : 0;
        if (n) items[kind] = n;
      }
      out[name] = { connected: !!manager?.isConnected?.(), items };
    }
  } catch { /* the API isn't up */ }
  return out;
}

/** Entries tracked per service (`DeviceTracker`s found on the app's services, one level down). */
function trackers(app: any) {
  const out: Record<string, number> = {};
  for (const [name, service] of Object.entries<any>(app ?? {})) {
    if (!service || typeof service !== 'object') continue;
    for (const [field, value] of Object.entries<any>(service)) {
      if (value instanceof DeviceTracker) out[`${name}.${field}`] = [...value.values()].length;
    }
  }
  return out;
}

/**
 * The app's memory for Diagnostics: Node's figures, V8's heap spaces, homey-api's cached items and the tracked devices.
 * With `gc`, the figures again after a full collection (it pauses the app for a moment).
 */
export async function memoryReport(homey: AppHomey, { gc = false } = {}): Promise<Record<string, unknown> | string> {
  try {
    return await readMemory(homey, gc);
  } catch (err) {
    return String(err);
  }
}

async function readMemory(homey: AppHomey, gc: boolean) {
  const out: Record<string, unknown> = {
    heap: processMemory(),
    heapSpaces: Object.fromEntries(getHeapSpaceStatistics().map(s => [s.space_name, mb(s.space_used_size)])),
    // The loaded scripts' source text, bytecode and compiled code (V8 keeps a script's source for lazy compiling).
    code: (({ code_and_metadata_size: code, bytecode_and_metadata_size: bytecode, external_script_source_size: source }) =>
      ({ code: mb(code), bytecode: mb(bytecode), externalSource: mb(source) }))(getHeapCodeStatistics()),
    apiCaches: await apiCaches(homey),
    trackers: trackers(homey.app),
    runtime: runtime(),
  };
  if (gc) out.afterGc = collect() ? processMemory() : 'gc not available';
  // After the collection, so only what's still held counts. Where the heap came from (lib/heapSampling.ts).
  out.sampling = await heapSample();
  return out;
}

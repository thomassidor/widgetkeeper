import { isTransientError, readFresh } from './DeviceTracker.js';

/** A subscription that came up this long after the device was read may have missed a change: the device is read once more. */
const LATE = 500;
/** How long homey-api gets to restore a lost subscription itself before it's made anew. */
const RESTORE_TIME = 30e3;
/** Subscriptions tried again at the same time, app-wide: a Homey too busy for them mustn't get them all at once. */
const RETRIES_AT_ONCE = 4;

type State = {
  devices: any,
  device: any,
  /** The tracked entries and recordings listening on this device object. */
  users: number,
  trying: boolean,
  failed: boolean,
  /** A change may have been missed: the device is read again (`readBehind()`) once it's subscribed. */
  stale: boolean,
  downSince: number | null,
  debug: (...args: any[]) => void,
};

export type LiveDevice = {
  /** Subscribed right now: changes come in. */
  readonly live: boolean,
  /** Called every minute: tries again when it isn't subscribed. */
  check(): void,
  stop(): void,
};

const states = new WeakMap<object, State>();

/**
 * Keeps a device's realtime subscription up, once its capability instances are made. `makeCapabilityInstance()` starts
 * the subscription and drops its error, and homey-api tries neither a failed one nor a failed restore after a
 * reconnect again, so the values would stand still for as long as the instances are kept (1.6.1's review,
 * 2026-12-22). A change made while it was down is brought in with one read of the device, one device at a time.
 * `readAt` is when the device's values were read. Only a first failure is logged, not each try.
 */
export function keepLive(devices: any, device: any, readAt: number, debug: (...args: any[]) => void): LiveDevice {
  if (typeof device?.connect !== 'function') return { live: true, check() {}, stop() {} };
  let s = states.get(device);
  if (!s) {
    const made: State = { devices, device, users: 0, trying: false, failed: false, stale: false, downSince: null, debug };
    const onReconnect = device.onReconnect;
    device.onReconnect = function restored(...args: unknown[]) {
      onReconnect?.apply(this, args);
      made.stale = true;
      readBehind(made);
    };
    states.set(device, s = made);
  }
  const state = s;
  state.users++;
  void connect(state, readAt); // joins the one `makeCapabilityInstance()` started
  let stopped = false;
  return {
    get live() { return device.__connected !== false; },
    check() { if (!stopped) check(state); },
    stop() {
      if (!stopped) state.users--;
      stopped = true;
    },
  };
}

async function connect(s: State, readAt: number) {
  if (s.trying) return;
  s.trying = true;
  try {
    await s.device.connect();
    if (s.device.__connected === false) return; // lost with the socket, see check()
    if (s.failed) s.debug(`Subscribed to ${s.device.name} (${s.device.id}) after all`);
    s.failed = false;
    if (Date.now() - readAt > LATE) s.stale = true;
    if (s.stale) readBehind(s);
  } catch (err) {
    if (!s.failed) s.debug(`Could not subscribe to ${s.device.name} (${s.device.id}), trying again:`, (err as Error)?.message ?? err);
    s.failed = true;
    s.stale = true;
  } finally {
    s.trying = false;
  }
}

function check(s: State) {
  if (s.trying) return;
  if (s.device.__connected !== false) {
    s.downSince = null;
    if (s.stale) readBehind(s);
    return;
  }
  if (s.failed) {
    void retry(s);
    return;
  }
  // Subscribed before and lost with the socket. homey-api restores it, but only tries once, and `connect()` then takes
  // it for subscribed: drop it. The next check subscribes, not this one, as a try still on its way would end it again.
  s.downSince ??= Date.now();
  if (Date.now() - s.downSince < RESTORE_TIME) return;
  s.downSince = null;
  s.failed = true;
  s.stale = true;
  s.trying = true;
  s.debug(`Lost the subscription to ${s.device.name} (${s.device.id}), subscribing again`);
  Promise.resolve(s.device.disconnect()).catch(() => {}).finally(() => { s.trying = false; });
}

let retrying = 0;
const waiting = new Set<State>();

/** `connect()` with at most `RETRIES_AT_ONCE` under way; one whose entries are gone meanwhile is left alone. */
async function retry(s: State) {
  waiting.add(s);
  if (retrying >= RETRIES_AT_ONCE) return;
  retrying++;
  for (const next of waiting) {
    waiting.delete(next);
    if (next.users > 0) await connect(next, 0);
  }
  retrying--;
}

/** The devices to read again, by id, per devices manager. */
const behind = new WeakMap<object, Map<string, Set<State>>>();

function readBehind(s: State) {
  let queue = behind.get(s.devices);
  const running = !!queue;
  if (!queue) behind.set(s.devices, queue = new Map());
  const id = String(s.device.id);
  const states = queue.get(id);
  if (states) states.add(s);
  else queue.set(id, new Set([s]));
  if (!running) void readQueue(s.devices, queue);
}

async function readQueue(devices: any, queue: Map<string, Set<State>>) {
  for (const [id, states] of queue) {
    queue.delete(id);
    const listening = [...states].filter(s => s.users > 0);
    if (!listening.length) continue;
    try {
      const fresh = await readFresh(devices, id);
      for (const s of listening) {
        s.stale = false;
        catchUp(s.device, fresh);
      }
    } catch (err) {
      for (const s of listening) s.stale = isTransientError(err); // the next check tries again
    }
  }
  behind.delete(devices);
}

/** Hands a fresh read's changed values to the device's capability instances, as if Homey had sent them. */
function catchUp(device: any, fresh: any) {
  for (const [capabilityId, cap] of Object.entries<any>(fresh?.capabilitiesObj ?? {})) {
    const had = device.capabilitiesObj?.[capabilityId];
    if (!had || cap?.value == null || cap.value === had.value) continue;
    const at = cap.lastUpdated ? new Date(cap.lastUpdated).getTime() : null;
    const was = had.lastUpdated ? new Date(had.lastUpdated).getTime() : null;
    if (at !== null && was !== null && at <= was) continue; // a newer one came in during the read
    device.emit('capability', { capabilityId, value: cap.value, transactionTime: at });
  }
}

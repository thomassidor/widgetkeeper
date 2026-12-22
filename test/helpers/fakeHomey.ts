import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { vi } from 'vitest';
import Secrets, { type SecretStorage } from '../../lib/secrets.js';

/**
 * `lib/appApi.ts` calls `HomeyAPI.createAppAPI({ homey })`. Service tests mock `homey-api` with
 * this so it hands back the fake API attached to the fake homey:
 * `vi.mock('homey-api', () => homeyApiMock)` (vi.mock must be in the test file to be hoisted).
 */
export const homeyApiMock = {
  HomeyAPI: {
    createAppAPI: async ({ homey }: any) => homey.fakeApi,
    /** A personal API key's API: the one registered in `keyApis` for the token (an Error is thrown), else a rejected key. */
    createLocalAPI: async ({ token }: { address: string, token: string }) => {
      const api = keyApis.get(token);
      if (!api) throw new Error('Invalid token');
      if (api instanceof Error) throw api;
      return api;
    },
  },
};

/** Personal API keys a test accepts: token → the API made with it (`HomeyAPI.createLocalAPI`). */
export const keyApis = new Map<string, any>();

export type FakeCap = {
  value?: unknown,
  type?: string,
  setable?: boolean,
  getable?: boolean,
  title?: string,
  units?: string,
  values?: { id: string, title?: string }[],
  min?: number,
  max?: number,
  step?: number,
  iconObj?: { id?: string, url?: string } | null,
  /** Whether Homey logs it in Insights. */
  insights?: boolean,
  decimals?: number,
  /** When the value last changed, an ISO string as Homey sends it. */
  lastUpdated?: string,
};

export type FakeDeviceOptions = {
  id?: string,
  name?: string,
  zone?: string,
  /** The device class (`light`, `curtain`, `blinds` …). */
  class?: string,
  caps: Record<string, FakeCap>,
  ui?: { quickAction?: string | null, quickActionOverride?: string | null, components?: { id: string, capabilities: string[] }[] },
  /** ms before a set value is reported back; `null` = never reported. */
  reportDelay?: number | null,
};

export type FakeDevice = ReturnType<typeof fakeDevice>;

export function fakeDevice({ id = 'dev1', name = 'Aircon', zone = 'z1', class: cls = 'other', caps, ui, reportDelay = 0 }: FakeDeviceOptions) {
  const listeners = new Map<string, ((value: unknown) => void)[]>();
  const device = {
    id,
    name,
    zone,
    class: cls,
    iconObj: null,
    ui: ui ?? {},
    capabilities: Object.keys(caps),
    capabilitiesObj: Object.fromEntries(Object.entries(caps).map(([k, c]) => [k, { id: k, ...c }])) as Record<string, any>,
    /** Every value sent, in order, as `capabilityId=value`. */
    sent: [] as string[],
    reportDelay,
    setCapabilityValue: vi.fn(async ({ capabilityId, value }: { capabilityId: string, value: unknown }) => {
      device.sent.push(`${capabilityId}=${JSON.stringify(value)}`);
      if (device.reportDelay == null) return;
      setTimeout(() => device.report(capabilityId, value), device.reportDelay);
    }),
    /** The device reports a new value (as if it changed on its own or confirmed a set). */
    report(capabilityId: string, value: unknown) {
      device.capabilitiesObj[capabilityId].value = value;
      device.capabilitiesObj[capabilityId].lastUpdated = new Date().toISOString();
      for (const cb of listeners.get(capabilityId) ?? []) cb(value);
    },
    makeCapabilityInstance: vi.fn((capabilityId: string, cb: (value: unknown) => void) => {
      listeners.set(capabilityId, [...(listeners.get(capabilityId) ?? []), cb]);
      return {
        destroy: vi.fn(() => {
          listeners.set(capabilityId, (listeners.get(capabilityId) ?? []).filter(x => x !== cb));
        }),
      };
    }),
    listenerCount(capabilityId: string) {
      return listeners.get(capabilityId)?.length ?? 0;
    },
  };
  return device;
}

export type FakeApiOptions = {
  devices?: FakeDevice[],
  zones?: Record<string, { name: string, id?: string, parent?: string | null }>,
  logs?: { id: string, ownerUri: string, ownerId: string }[],
  logEntries?: (args: { uri: string, id: string, resolution: string }) => unknown,
  prices?: (args: { date: string }) => unknown,
  currency?: unknown,
  priceType?: unknown, // Homey's electricity price type: 'dynamic' (the default) or 'fixed'
  fixedPrice?: unknown, // the `electricityPriceFixed` option
  priceCosts?: unknown, // the dynamic price's user costs: `{mathExpression}`
  variables?: FakeVariable[], // Logic variables
};

export type FakeVariable = { id: string, name: string, type: string, value: unknown };

/** Homey's Logic manager: variables, a connection and the `variable.*` events. */
export function fakeLogic(variables: FakeVariable[] = []) {
  const vars = new Map(variables.map(v => [v.id, { ...v }]));
  const listeners = new Map<string, ((data: any) => void)[]>();
  const logic = {
    vars,
    connected: false,
    connect: vi.fn(async () => { logic.connected = true; }),
    disconnect: vi.fn(async () => { logic.connected = false; }),
    getVariables: vi.fn(async (_opts?: object) => Object.fromEntries([...vars].map(([id, v]) => [id, { ...v }]))),
    getVariable: vi.fn(async ({ id }: { id: string }) => {
      const v = vars.get(id);
      if (!v) throw new Error(`No variable ${id}`);
      return { ...v };
    }),
    updateVariable: vi.fn(async ({ id, variable }: { id: string, variable: { value: unknown } }) => {
      const v = vars.get(id);
      if (!v) throw new Error(`No variable ${id}`);
      v.value = variable.value;
    }),
    on: vi.fn((event: string, cb: (data: any) => void) => { listeners.set(event, [...(listeners.get(event) ?? []), cb]); }),
    off: vi.fn((event: string, cb: (data: any) => void) => { listeners.set(event, (listeners.get(event) ?? []).filter(x => x !== cb)); }),
    /** Homey sends a `variable.<op>` event (as if a flow changed it). */
    emit(event: string, data: any) {
      if (event === 'variable.update' || event === 'variable.create') vars.set(data.id, { ...vars.get(data.id), ...data });
      if (event === 'variable.delete') vars.delete(data.id);
      for (const cb of listeners.get(event) ?? []) cb(data);
    },
    listenerCount(event: string) {
      return listeners.get(event)?.length ?? 0;
    },
  };
  return logic;
}

export function fakeApi(opts: FakeApiOptions = {}) {
  const byId = () => Object.fromEntries((opts.devices ?? []).map(d => [d.id, d]));
  return {
    devices: {
      getDevice: vi.fn(async ({ id }: { id: string }) => {
        const d = byId()[id];
        if (!d) throw new Error(`No device ${id}`);
        return d;
      }),
      getDevices: vi.fn(async () => byId()),
    },
    zones: { getZones: vi.fn(async () => opts.zones ?? {}) },
    insights: {
      getLogs: vi.fn(async () => Object.fromEntries((opts.logs ?? []).map(l => [l.id, l]))),
      // Like Homey, reading a log that doesn't exist throws.
      getLogEntries: vi.fn(async (args: any) => {
        if (opts.logs && !opts.logs.some(l => l.id === args.id)) throw new Error(`Log not found: ${args.id}`);
        return opts.logEntries?.(args) ?? { values: [] };
      }),
    },
    energy: {
      fetchDynamicElectricityPrices: vi.fn(async (args: { date: string }) => opts.prices?.(args) ?? {}),
      getCurrency: vi.fn(async () => opts.currency ?? 'DKK'),
      getElectricityPriceType: vi.fn(async () => opts.priceType ?? 'dynamic'),
      getOptionElectricityPriceFixed: vi.fn(async () => opts.fixedPrice ?? { value: null }),
      getDynamicElectricityPriceUserCosts: vi.fn(async () => opts.priceCosts ?? { mathExpression: null }),
    },
    logic: fakeLogic(opts.variables),
  };
}

/** The secrets file in memory (`text` is what was written last). */
export function memoryStorage(text: string | null = null): SecretStorage & { text: string | null } {
  return { text, read() { return this.text; }, write(t) { this.text = t; } };
}

export function fakeHomey(api: ReturnType<typeof fakeApi>) {
  const settings = new Map<string, unknown>();
  // Homey's ManagerSettings is an EventEmitter: `set` and `unset` with the key.
  const listeners: Record<string, ((key: string) => void)[]> = {};
  const emit = (event: string, key: string) => { for (const fn of listeners[event] ?? []) fn(key); };
  const homey = {
    fakeApi: api,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (t: any) => clearTimeout(t),
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (t: any) => clearInterval(t),
    api: { realtime: vi.fn(), getLocalUrl: async () => 'http://127.0.0.1:80' },
    clock: { getTimezone: () => 'Europe/Copenhagen' },
    i18n: { getLanguage: () => 'en' },
    settings: {
      get: (key: string) => settings.get(key) ?? null,
      set: vi.fn((key: string, value: unknown) => { settings.set(key, JSON.parse(JSON.stringify(value))); emit('set', key); }),
      unset: vi.fn((key: string) => { settings.delete(key); emit('unset', key); }),
      on: (event: string, fn: (key: string) => void) => { (listeners[event] ??= []).push(fn); },
      getKeys: () => [...settings.keys()],
    },
    notifications: { createNotification: vi.fn(async (_n: { excerpt: string }) => {}) },
    geolocation: { getLatitude: () => 55.6761234, getLongitude: () => 12.5683456, on: vi.fn(), off: vi.fn() },
    manifest: { id: 'com.thomassidor.widgetkeeper', version: '0.3.0' },
    __: () => undefined,
  } as any;
  Secrets.for(homey, () => {}, memoryStorage());
  return homey;
}

/**
 * A device as homey-api makes it, with homey-api's own classes and subscriptions over a fake socket (`fakeDevice()`'s
 * always work): each read is a new object, `failSubscribes` makes the next subscribes fail, and `drop()`/`restore()`
 * lose the socket and bring it back. A change (`report()`) is only sent while the socket is subscribed.
 */
export function realtimeDevice({ id = 'd1', name = 'Sensor', ...rest }: { id?: string, name?: string, class?: string, capabilitiesObj: Record<string, any> } & Record<string, any>) {
  const base = '../../node_modules/homey-api/lib/HomeyAPI/HomeyAPIV3/';
  const require = createRequire(import.meta.url);
  const Device = require(`${base}ManagerDevices/Device.js`);
  const Registry = require(`${base}SubscriptionRegistry.js`);
  class Item extends Device { static ID = 'device'; }
  const props = { name, zone: 'z1', class: 'other', ui: {}, capabilities: Object.keys(rest.capabilitiesObj), ...rest };
  const uri = `homey:device:${id}`;
  let subscribed = false;
  const socket = new EventEmitter();
  const send = socket.emit.bind(socket);
  socket.emit = ((event: string, u: string, cb: (err: Error | null) => void) => {
    if (event === 'unsubscribe') { subscribed = false; return true; }
    if (event !== 'subscribe') return send(event, u, cb);
    world.subscribes++;
    const fails = world.failSubscribes > 0;
    if (fails) world.failSubscribes--;
    setTimeout(() => {
      if (!fails) subscribed = true;
      cb(fails ? new Error('Failed to subscribe (Timeout after 10000ms).') : null);
    }, world.subscribeTime);
    return true;
  }) as any;
  const session: any = Object.assign(new EventEmitter(), {
    revision: 1, homeySocket: socket, connected: true, isConnected: () => session.connected, ensureConnected: async () => ({ homeySocket: socket, revision: session.revision }),
  });
  class HomeyApi {
    static SUBSCRIBE_TIMEOUT = 10e3;
    __debug() {}
    subscribe(u: string, handlers: unknown): unknown { return registry.subscribe(u, handlers); }
  }
  const homey = new HomeyApi();
  const registry = new Registry({ homey, session });
  const world = {
    id,
    subscribes: 0,
    failSubscribes: 0,
    subscribeTime: 1,
    read: () => new (Item as any)({ id, homey, manager: { __debug() {}, scheduleRefresh() {} }, properties: Item.transformGet(JSON.parse(JSON.stringify(props))) }),
    report(capabilityId: string, value: unknown) {
      const at = Date.now();
      Object.assign(props.capabilitiesObj[capabilityId], { value, lastUpdated: new Date(at).toISOString() });
      if (subscribed) send(uri, 'capability', { capabilityId, value, transactionId: 'x', transactionTime: at });
    },
    drop() {
      session.connected = subscribed = false;
      session.emit('disconnect', 'transport close');
    },
    restore() {
      session.connected = true;
      session.revision++;
      session.emit('ready', { revision: session.revision, homeySocket: socket, isReconnect: true });
    },
  };
  return world;
}

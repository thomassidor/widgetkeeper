import type { App } from 'homey';
import type { KeyUse } from './PersonalApiKey.js';

type Homey = App['homey'];

/** Widget API handlers (each widget's `api.ts` default export), by widget id. */
export type WidgetApis = Record<string, Record<string, (args: any) => Promise<unknown>>>;

/**
 * A widget's API route: the handler of its own `api.ts` whose method and path (from the manifest, i.e. its
 * `widget.compose.json`) match, or null. Only those routes can be reached, as from the widget's own frame.
 */
export function findWidgetRoute(homey: Homey, apis: WidgetApis, type: string, method: string, path: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(apis, type)) return null;
  const routes = (homey.manifest as any)?.widgets?.[type]?.api ?? {};
  for (const [name, route] of Object.entries(routes) as [string, any][]) {
    if (route?.method === method && route?.path === path && typeof apis[type]?.[name] === 'function') return name;
  }
  return null;
}

/** A widget's request (`Homey.api(method, path, body)` in its frame), handed to that widget's API. */
export function callWidgetRoute(homey: Homey, apis: WidgetApis, type: string, method: string, path: string, query: unknown, body: unknown, via = 'web') {
  const route = findWidgetRoute(homey, apis, type, method, path);
  if (!route) throw new Error(`Not a widget route: ${type} ${method} ${path}`);
  const q = query && typeof query === 'object' ? Object.fromEntries(
    Object.entries(query as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
  ) : {};
  // `via`: who passed it on (`web`, `stack`, `custom`), for a handler's debug line; Homey's own calls have none.
  return apis[type][route]({ homey, query: q, body: body ?? {}, params: {}, via });
}

/** The personal API key use an autocomplete acts with (the app's stored key), or null: only the Smart Stack's dashboards. */
export function autocompleteKeyUse(type: string, setting: string): KeyUse | null {
  return type === 'stack' && setting === 'dashboard' ? 'dashboards' : null;
}

/**
 * The personal API key use a widget route acts with (the app's stored key: changing a variable, starting a flow,
 * running a speaker's card, reading a dashboard, starting a Mood), or null for a route that doesn't. A Smart Stack's `/call` is its
 * page's route.
 */
export function routeKeyUse(type: string, method: string, path: string, body: unknown): KeyUse | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  switch (`${type} ${method} ${path}`) {
    case 'variables POST /set': return 'variables';
    case 'varpresets POST /set': return 'variables';
    case 'flows POST /trigger': return 'flows';
    case 'keypad POST /press': {
      // A Keypad button starts a Flow, or sets its state: a variable through the key, a capability with the app's own
      // token (`DEVICE_WRITES`). Any `flow` is only ever started (`KeypadService.act()` refuses one that isn't a Flow's
      // id), so its source can't be set under the Start Flows check.
      const source = b.flow ? '' : String(b.source ?? '');
      return source.startsWith('cap:') ? null : source.startsWith('var:') ? 'variables' : 'flows';
    }
    case 'media POST /button': return String(b.id ?? '').startsWith('card:') ? 'cards' : 'flows';
    case 'stack GET /pages': return 'dashboards';
    case 'custom POST /variable': return 'variables';
    case 'custom POST /flow': return 'flows';
    // A button's action: a variable or a Flow through the key, a device value with the app's token (`DEVICE_WRITES`).
    // A Flow input's value is only stored by the app, with no key. The service refuses an action whose kind isn't `do`,
    // so anything else is checked as the stricter Start Flows.
    case 'custom POST /action': return b.do === 'set' || b.do === 'input' ? null : b.do === 'variable' ? 'variables' : 'flows';
    case 'lights POST /mood': return 'moods';
    case 'lightrooms POST /mood': return 'moods';
    case 'moods POST /mood': return 'moods';
    case 'stack POST /call': return routeKeyUse(String(b.type ?? ''), String(b.method ?? ''), String(b.path ?? ''), b.body);
    // A Widget Builder canvas's widget: its own route's (the request names its type, which must be the canvas's).
    case 'custom POST /call': return b.type === 'custom' || b.type === 'stack' ? null : routeKeyUse(String(b.type ?? ''), String(b.method ?? ''), String(b.path ?? ''), b.body);
    default: return null;
  }
}

/**
 * The widget routes that change a device with the app's own token (`setCapabilityValue`). Homey lets a personal key do
 * that itself only with `homey.device.control`, so a web dashboards page's key is held to it too (`pageKeyUse()`).
 */
export const DEVICE_WRITES: readonly string[] = [
  'quickactions POST /trigger',
  'groupaction POST /trigger',
  'adaptive POST /trigger',
  'devicepanel POST /set',
  'lights POST /set',
  'lightrooms POST /set',
  'curtains POST /set',
  'locks POST /set',
  'locks POST /open',
  'thermostat POST /apply',
  'media POST /set',
  'keypad POST /press',
  'custom POST /set',
  'custom POST /action',
];

/**
 * What a web dashboards page's own key must be allowed for a widget route (`/web/call`): the stored key's use
 * (`routeKeyUse()`), `devices` for a device change (`DEVICE_WRITES`), or null. A Smart Stack's `/call` is its page's route.
 */
export function pageKeyUse(type: string, method: string, path: string, body: unknown): KeyUse | null {
  const route = `${type} ${method} ${path}`;
  if (route === 'stack POST /call' || route === 'custom POST /call') {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const [t, m, p] = [String(b.type ?? ''), String(b.method ?? ''), String(b.path ?? '')];
    // A stack page can't reach the stack's own routes (`PAGE_APIS` has no stack), so there's one level only.
    return t === 'stack' || t === 'custom' ? null : pageKeyUse(t, m, p, b.body);
  }
  // A Widget Builder action only changes a device when it sets one (`do: 'set'`); a Flow input is the app's own store.
  if (route === 'custom POST /action' && (body as { do?: unknown } | null)?.do === 'input') return null;
  return routeKeyUse(type, method, path, body) ?? (DEVICE_WRITES.includes(route) ? 'devices' : null);
}

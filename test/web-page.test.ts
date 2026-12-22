import { describe, expect, it, vi } from 'vitest';
import { webPageSource } from './helpers/webPage.js';

/**
 * The web dashboards page's pure helpers, run from its own source (settings/dashboard.js and its parts): the page is one closure
 * (no module to import), so each function is read out by name, with what it uses from around it given in.
 */
const SOURCE = webPageSource();

/** A function's whole source (`function name(…) {…}`), found by its name. */
function fn(name: string): string {
  const start = SOURCE.indexOf(`function ${name}(`);
  expect(start, `function ${name} in the web dashboards page`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = SOURCE.indexOf('{', SOURCE.indexOf(')', start)); i < SOURCE.length; i++) {
    if (SOURCE[i] === '{') depth++;
    else if (SOURCE[i] === '}' && --depth === 0) return SOURCE.slice(start, i + 1);
  }
  throw new Error(`No end to function ${name}`);
}

/** A `const NAME = …;` line. */
function constant(name: string): string {
  const m = SOURCE.match(new RegExp(`\\n\\s*(const ${name} = [^\\n]*;)\\n`));
  expect(m, `const ${name} in the web dashboards page`).toBeTruthy();
  return m![1];
}

const PAGE = 'http://192.168.1.20/app/com.thomassidor.widgetkeeper/settings/dashboard.html';

function load(homeyRequest = vi.fn(async (method: string, path: string, body?: unknown) => ({ method, path, body }))) {
  const location = new URL(`${PAGE}#/`);
  const helpers = new Function('location', 'homeyRequest', 'APP_ID', [
    constant('HEX'), fn('hexEncode'), fn('hexDecode'), fn('bracketQuery'), fn('appWidget'), fn('appApi'), fn('dashboardLink'), fn('webUrl'),
    'return { hexEncode, hexDecode, bracketQuery, appWidget, appApi, dashboardLink, webUrl };',
  ].join('\n'))(location, homeyRequest, 'com.thomassidor.widgetkeeper');
  return { ...helpers, homeyRequest };
}

describe('web dashboards page: crossframe messages (hexEncode/hexDecode)', () => {
  it("encodes each UTF-16 unit as 4 hex digits, as Homey's SDK reads them, and back", () => {
    const { hexEncode, hexDecode } = load();
    expect(hexEncode('A{')).toBe('0041007b');
    for (const text of ['', 'Æblegrød', '{"type":"tx","data":{"a":[1,2]}}', 'Ünïcødé 🍎 中文 \u0000￿']) {
      expect(hexDecode(hexEncode(text))).toBe(text);
    }
  });
});

describe('web dashboards page: Widget background (surfaceColours)', () => {
  const surfaceColours = new Function(`${fn('surfaceColours')}\nreturn surfaceColours;`)();

  it('is nothing at 100 or without one', () => {
    expect(surfaceColours('#f3eee4', 100, false)).toBeNull();
    expect(surfaceColours('#f3eee4', undefined, false)).toBeNull();
  });

  it("mixes this mode's tile into the backdrop", () => {
    expect(surfaceColours('#f3eee4', 0, false).colour).toBe('#f3eee4');
    expect(surfaceColours('#000000', 50, false).colour).toBe('#808080');
    expect(surfaceColours('#ffffff', 95, true).colour).toBe('#24252b');
  });

  it('eases a faint line in below a quarter, against the fill', () => {
    expect(surfaceColours('#f3eee4', 25, false).line).toBe('');
    expect(surfaceColours('#f3eee4', 10, false).line).toBe('rgb(0 0 0 / 0.029)');
    expect(surfaceColours('#f3eee4', 0, false).line).toBe('rgb(0 0 0 / 0.08)');
    expect(surfaceColours('#1f1a13', 0, true).line).toBe('rgb(255 255 255 / 0.08)');
  });
});

describe('web dashboards page: a custom background (hardToRead)', () => {
  const hardToRead = new Function(`${fn('hardToRead')}\nreturn hardToRead;`)();

  it("warns when the mode's text is under 4.5:1 on the colour", () => {
    expect(hardToRead('#ffee00', true)).toBe(true); // bright yellow under dark mode's light text
    expect(hardToRead('#ffee00', false)).toBe(false);
    expect(hardToRead('#102030', true)).toBe(false);
    expect(hardToRead('#102030', false)).toBe(true); // dark blue under light mode's dark text
  });
});

describe("web dashboards page: another app's widget API (appApi)", () => {
  const garden = { appId: 'com.example.garden', widgetId: 'plants' };
  const BASE = '/app/com.example.garden/widget/plants/api';

  it("calls the widget's own route with the page's key", async () => {
    const { appApi, homeyRequest } = load();
    await appApi(garden, 'GET', '/state', 'a=1&b=2');
    await appApi(garden, 'POST', 'water', '', null);
    await appApi(garden, 'PUT', '/a/b', '', { x: 1 });
    expect(homeyRequest.mock.calls).toEqual([
      ['GET', `${BASE}/state?a=1&b=2`, undefined],
      ['POST', `${BASE}/water`, {}],
      ['PUT', `${BASE}/a/b`, { x: 1 }],
    ]);
  });

  it.each([
    '/../../manager/users', '/..', '/./../x', '/%2e%2e/%2e%2e/manager/users', '/%2E%2E/x', '\\..\\..\\manager', '/x/../../y',
    '/state#frag', '/state?x=1',
  ])('refuses %s, which would leave the widget route', async (path) => {
    const { appApi, homeyRequest } = load();
    await expect(appApi(garden, 'GET', path, '')).rejects.toThrow(/Not a widget route/);
    expect(homeyRequest).not.toHaveBeenCalled();
  });

  it('keeps whatever it lets through under the widget route', async () => {
    const { appApi, homeyRequest } = load();
    for (const path of ['//evil.example/x', 'https://evil.example/x', '/%2Fmanager', '/a%2F..%2F..%2Fb', '/~x']) {
      await appApi(garden, 'GET', path, '').catch(() => {});
    }
    for (const [, path] of homeyRequest.mock.calls) expect(path.startsWith(`${BASE}/`)).toBe(true);
  });

  it("can't be pointed at another app or route through its ids", async () => {
    const { appApi, homeyRequest } = load();
    await expect(appApi({ appId: '..', widgetId: 'x' }, 'GET', '/state', '')).rejects.toThrow(/Not a widget route/);
    await appApi({ appId: 'a/b', widgetId: 'c?d' }, 'GET', '/state', '');
    expect(homeyRequest.mock.calls[0][1]).toBe('/app/a%2Fb/widget/c%3Fd/api/state');
  });

  it("reads another app's widget type, never our own app's", () => {
    const { appWidget } = load();
    expect(appWidget('homey:app:com.example.garden:plants')).toEqual(garden);
    expect(appWidget('homey:app:com.thomassidor.widgetkeeper:clock')).toBeNull();
    for (const type of [
      'clock', 'homey:app:com.example.garden', 'homey:app:com.example garden:plants', 'homey:app:x:y/z', 'homey:device:abc:x', null,
      // `/app/../widgets/<id>` would be the Homey's `/widgets/<id>`
      'homey:app:..:plants', 'homey:app:.:plants', 'homey:app:.hidden:plants',
    ]) {
      expect([type, appWidget(type)]).toEqual([type, null]);
    }
  });

  it("puts another app's autocomplete settings in Homey's bracketed query form", () => {
    const { bracketQuery } = load();
    const q = bracketQuery(new URLSearchParams({ settingId: 'plant' }), { device: { id: 'd1', name: 'Fern' }, n: 2, skip: null, on: false }, 'settings');
    expect(q.toString()).toBe('settingId=plant&settings%5Bdevice%5D%5Bid%5D=d1&settings%5Bdevice%5D%5Bname%5D=Fern&settings%5Bn%5D=2&settings%5Bon%5D=false');
  });
});

describe("web dashboards page: a widget's link to a dashboard (dashboardLink)", () => {
  const frame = { iframe: { src: '../widgets/shortcuts/index.html?widgetInstanceId=web-a-w1' } };
  const FRAME_PAGE = 'http://192.168.1.20/app/com.thomassidor.widgetkeeper/widgets/shortcuts/index.html';

  it("opens a dashboard of this page, linked from the page or from the frame's own document", () => {
    const { dashboardLink } = load();
    expect(dashboardLink('#/d/hall', frame)).toBe('hall');
    expect(dashboardLink(`${PAGE}#/d/Hall_2-b`, frame)).toBe('Hall_2-b');
    expect(dashboardLink(`${FRAME_PAGE}#/d/hall`, frame)).toBe('hall');
  });

  it.each([
    'http://evil.example/app/com.thomassidor.widgetkeeper/settings/dashboard.html#/d/hall',
    'http://192.168.1.20/app/com.other/settings/dashboard.html#/d/hall',
    '#/d/hall/edit', '#/d/../x', '#/d/a b', '#/d/', '#/', 'javascript:alert(1)//#/d/hall', 'http://[', '',
  ])('opens no dashboard for %s', (url) => {
    const { dashboardLink } = load();
    expect(dashboardLink(url, frame)).toBeNull();
  });
});

describe("web dashboards page: a widget's popup() opens only web addresses (webUrl)", () => {
  it('takes http and https, relative ones against the page', () => {
    const { webUrl } = load();
    expect(webUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(webUrl('http://192.168.1.20/x')).toBe('http://192.168.1.20/x');
    expect(webUrl('/manager/x')).toBe('http://192.168.1.20/manager/x');
  });

  // The page opens it itself, with its own origin: a sandboxed widget mustn't run script there (the key).
  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>1</script>', 'blob:http://192.168.1.20/x', 'file:///etc/passwd', 'http://['])('refuses %s', (url) => {
    const { webUrl } = load();
    expect(webUrl(url)).toBeNull();
  });
});

describe('web dashboards page: kiosk mode (takeKiosk)', () => {
  function kioskPage(address: string) {
    const location = new URL(address);
    const history = { replaceState: vi.fn((_s: unknown, _t: string, url: string) => { location.href = new URL(url, location.href).href; }) };
    const { takeKiosk } = new Function('location', 'history', `${fn('takeKiosk')}\nreturn { takeKiosk };`)(location, history);
    return { takeKiosk: takeKiosk as () => boolean, location, history };
  }

  it("reads it from the address's query", () => {
    expect(kioskPage(`${PAGE}?kiosk=1#/d/kitchen`).takeKiosk()).toBe(true);
    expect(kioskPage(`${PAGE}?kiosk=true#/d/kitchen`).takeKiosk()).toBe(true);
    expect(kioskPage(`${PAGE}?kiosk=0#/d/kitchen`).takeKiosk()).toBe(false);
    const plain = kioskPage(`${PAGE}#/d/kitchen`);
    expect(plain.takeKiosk()).toBe(false);
    expect(plain.history.replaceState).not.toHaveBeenCalled();
  });

  it("moves it from the hash's query to the address's, leaving a screen's code for takeCode", () => {
    const route = kioskPage(`${PAGE}#/d/kitchen?kiosk=1`);
    expect(route.takeKiosk()).toBe(true);
    expect([route.location.search, route.location.hash]).toEqual(['?kiosk=1', '#/d/kitchen']);
    const withCode = kioskPage(`${PAGE}#/d/kitchen?kiosk=1&code=ABCD-EFGH`);
    expect(withCode.takeKiosk()).toBe(true);
    expect(withCode.location.hash).toBe('#/d/kitchen?code=ABCD-EFGH');
    const codeFirst = kioskPage(`${PAGE}?x=2#code=ABCD-EFGH&kiosk=1`);
    expect(codeFirst.takeKiosk()).toBe(true);
    expect([codeFirst.location.search, codeFirst.location.hash]).toEqual(['?x=2&kiosk=1', '#code=ABCD-EFGH']);
    // Turned off again from the hash.
    const off = kioskPage(`${PAGE}?kiosk=1#/d/kitchen?kiosk=0`);
    expect(off.takeKiosk()).toBe(false);
    expect(off.location.hash).toBe('#/d/kitchen');
  });

  it('takes the side pane\'s nav=1 along, or the route would not match', () => {
    const page = kioskPage(`${PAGE}#/d/kitchen?kiosk=1&nav=1`);
    expect(page.takeKiosk()).toBe(true);
    expect([page.location.search, page.location.hash]).toEqual(['?kiosk=1&nav=1', '#/d/kitchen']);
  });

  it('takes scale along too', () => {
    const page = kioskPage(`${PAGE}#/d/kitchen?scale=0.8`);
    expect(page.takeKiosk()).toBe(false);
    expect([page.location.search, page.location.hash]).toEqual(['?scale=0.8', '#/d/kitchen']);
  });
});

describe('web dashboards page: ?scale= (pageScale)', () => {
  const pageScale = (search: string) => new Function('location', `${fn('pageScale')}\nreturn pageScale();`)(new URL(`${PAGE}${search}`));

  it('reads a factor or a percentage', () => {
    expect(['?scale=0.8', '?scale=.8', '?scale=0,8', '?scale=80', '?scale=80%', '?scale=80%25'].map(pageScale)).toEqual([0.8, 0.8, 0.8, 0.8, 0.8, 0.8]);
    expect(pageScale('?kiosk=1&scale=1.5')).toBe(1.5);
  });

  it('keeps it between a quarter and four times', () => {
    expect(['?scale=0.01', '?scale=9', '?scale=1000'].map(pageScale)).toEqual([0.25, 4, 4]);
  });

  it('is 1 without one, or for anything else', () => {
    expect(['', '?scale=', '?scale=0', '?scale=-2', '?scale=big', '?scale=1e3'].map(pageScale)).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe("web dashboards page: a screen's code (takeCode, useCode)", () => {
  /** The page's code helpers, on an address, with `fetch` answering `answer` (status 200 unless given). */
  function codePage(hash: string, answer: unknown = null, status = 200) {
    const location = new URL(`${PAGE}${hash}`);
    const history = { replaceState: vi.fn((_s: unknown, _t: string, url: string) => { location.href = new URL(url, location.href).href; }) };
    const stored = new Map<string, string | null>([['widgetkeeper.web.key', 'old-key'], ['widgetkeeper.web.session', 'old-session']]);
    const fetch = vi.fn(async () => ({ ok: status < 400, json: async () => answer }));
    const wd: any = { key: 'old-key', session: 'old-session' };
    const forgetKey = vi.fn(() => { wd.key = null; stored.set('widgetkeeper.web.key', null); });
    const helpers = new Function('location', 'history', 'fetch', 'wd', 'storageSet', 'forgetKey', 't', 'APP_ID', 'AWAY',
      'KEY_STORAGE', 'SESSION_STORAGE', [
        constant('REQUEST_MS'), constant('isScreenCode'), fn('takeCode'), `async ${fn('useCode')}`, 'return { isScreenCode, takeCode, useCode };',
      ].join('\n'))(location, history, fetch, wd, (k: string, v: string | null) => stored.set(k, v), forgetKey,
      (k: string, tokens?: object) => `${k}${tokens ? JSON.stringify(tokens) : ''}`, 'com.thomassidor.widgetkeeper', false,
      'widgetkeeper.web.key', 'widgetkeeper.web.session');
    return { ...helpers, location, fetch, wd, stored, forgetKey };
  }

  it('takes the code out of the address, alone or after a dashboard', () => {
    const alone = codePage('#code=ABCD-EFGH');
    expect(alone.takeCode()).toBe('ABCD-EFGH');
    expect(alone.location.hash).toBe('');
    const after = codePage('#/d/kitchen?code=abcdefgh');
    expect(after.takeCode()).toBe('abcdefgh');
    expect(after.location.hash).toBe('#/d/kitchen');
    expect(codePage('#/d/kitchen').takeCode()).toBeNull();
  });

  it('tells a typed code from an API key', () => {
    const { isScreenCode } = codePage('#/');
    expect(['ABCD-EFGH', 'abcdefgh', 'abcd efgh'].map(isScreenCode)).toEqual([true, true, true]);
    expect(['3b1c7d0e-1111-2222-3333-444455556666:aaaa:bbbb', 'ABCDEFG', ''].map(isScreenCode)).toEqual([false, false, false]);
  });

  it('swaps a code for the key and session without a key of its own', async () => {
    const page = codePage('#/', { ok: true, key: 'screen-key', session: 'screen-session' });
    await expect(page.useCode('ABCD-EFGH')).resolves.toBeNull();
    expect(page.fetch).toHaveBeenCalledWith('/api/app/com.thomassidor.widgetkeeper/web/screen-code', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"ABCD-EFGH"}', signal: expect.any(AbortSignal),
    });
    expect([page.wd.key, page.wd.session]).toEqual(['screen-key', 'screen-session']);
    expect(page.stored.get('widgetkeeper.web.key')).toBe('screen-key');
    // Without a session (no password, or one the screen needs again), the one stored stays.
    const noSession = codePage('#/', { ok: true, key: 'screen-key' });
    await noSession.useCode('ABCD-EFGH');
    expect(noSession.wd.session).toBe('old-session');
  });

  it("opens the screen's dashboard after its code, unless the address names one", async () => {
    const front = codePage('', { ok: true, key: 'screen-key', dashboard: 'kitchen' });
    await front.useCode('ABCD-EFGH');
    expect(front.location.hash).toBe('#/d/kitchen');
    const named = codePage('#/d/hall', { ok: true, key: 'screen-key', dashboard: 'kitchen' });
    await named.useCode('ABCD-EFGH');
    expect(named.location.hash).toBe('#/d/hall');
    const odd = codePage('#/', { ok: true, key: 'screen-key', dashboard: '../x' });
    await odd.useCode('ABCD-EFGH');
    expect(odd.location.hash).toBe('#/');
  });

  it('forgets what this browser stored for a removed code, but not for the lock or a failure', async () => {
    const wrong = codePage('#/', { ok: false, reason: 'wrong' });
    await expect(wrong.useCode('ABCD-EFGH')).resolves.toEqual({ text: 'screenCodeWrong', passing: false });
    expect([wrong.forgetKey.mock.calls.length, wrong.wd.session, wrong.stored.get('widgetkeeper.web.session')]).toEqual([1, null, null]);
    const locked = codePage('#/', { ok: false, reason: 'locked', retryAfter: 60 });
    await expect(locked.useCode('ABCD-EFGH')).resolves.toEqual({ text: 'screenCodeLocked{"seconds":60}', passing: true });
    expect(locked.forgetKey).not.toHaveBeenCalled();
    const off = codePage('#/', { error: 'Web dashboards are turned off' }, 500);
    await expect(off.useCode('ABCD-EFGH')).resolves.toEqual({ text: 'off', passing: true });
    const down = codePage('#/', null, 502);
    await expect(down.useCode('ABCD-EFGH')).resolves.toEqual({ text: 'loadFailed', passing: true });
    expect(down.wd.key).toBe('old-key');
    // The code is right, but its key can't open the page: nothing to keep, and only a new code helps.
    const weak = codePage('#/', { ok: false, reason: 'keyApps' });
    await expect(weak.useCode('ABCD-EFGH')).resolves.toEqual({ text: 'screenCodeKey', passing: false });
    expect(weak.wd.session).toBeNull();
  });
});

describe('web dashboards page: a key Homey turns down (rejected)', () => {
  // Homey answers the app's own API only for a key with Control Apps: a Devices key got `403 Missing Scopes` (a 1.4.3
  // user's report, checked on the Homey 2026-12-17), so the sign-in screen names what's missing.
  const rejected = new Function('t', `${fn('rejected')}\nreturn rejected;`)((k: string) => k);

  it('names Control Apps for a missing scope, else says the key was refused', () => {
    expect(rejected({ unauthorized: true, missingScopes: true })).toBe('keyNoApps');
    expect(rejected({ unauthorized: true, missingScopes: false })).toBe('keyRejected');
    expect(rejected(undefined)).toBe('keyRejected');
  });

  it("marks only the app's own 403 Missing Scopes so", () => {
    expect(fn('fetchJson')).toMatch(/missingScopes = ours && res\.status === 403 && \/missing scopes\/i\.test/);
  });
});

describe('web dashboards page: Undo in the editor (withUndo)', () => {
  function setup() {
    const wd: any = { current: { editing: true, dashboard: { id: 'd', columns: [[{ id: 'a' }, { id: 'b' }], []] } }, syncGrid: vi.fn() };
    const toast = vi.fn((_text: string, _action: any) => ({ remove: vi.fn() }));
    const persist = vi.fn();
    const { withUndo } = new Function('wd', 'toast', 'persist', 't', [
      constant('UNDO_MS'), 'let undoNode = null;', fn('dismissUndo'), fn('withUndo'), 'return { withUndo };',
    ].join('\n'))(wd, toast, persist, (key: string) => key);
    return { wd, toast, persist, withUndo };
  }

  it('offers to put the widgets back after a change, and saves when it does', () => {
    const { wd, toast, persist, withUndo } = setup();
    withUndo('widgetRemoved', () => wd.current.dashboard.columns[0].splice(0, 1));
    expect(wd.current.dashboard.columns[0]).toEqual([{ id: 'b' }]);
    expect(toast).toHaveBeenCalledWith('widgetRemoved', expect.objectContaining({ label: 'undo', ms: 8000 }));
    toast.mock.calls[0][1].run();
    expect(wd.current.dashboard.columns).toEqual([[{ id: 'a' }, { id: 'b' }], []]);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(wd.syncGrid).toHaveBeenCalledTimes(1);
  });

  it("puts them back on the app's copy, when the save's answer took the dashboard's place", () => {
    const { wd, toast, persist, withUndo } = setup();
    withUndo('widgetRemoved', () => wd.current.dashboard.columns[0].splice(0, 1));
    wd.current.dashboard = { id: 'd', columns: [[{ id: 'b', corrected: true }], []] };
    toast.mock.calls[0][1].run();
    expect(wd.current.dashboard.columns).toEqual([[{ id: 'a' }, { id: 'b' }], []]);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('offers nothing when nothing changed (a move at the edge)', () => {
    const { toast, withUndo } = setup();
    withUndo('widgetMoved', () => {});
    expect(toast).not.toHaveBeenCalled();
  });

  it("touches nothing once another dashboard is open, or the editor closed", () => {
    for (const leave of [(wd: any) => { wd.current = { editing: true, dashboard: { id: 'other', columns: [] } }; }, (wd: any) => { wd.current.editing = false; }, (wd: any) => { wd.current = null; }]) {
      const { wd, toast, persist, withUndo } = setup();
      withUndo('widgetRemoved', () => wd.current.dashboard.columns[0].splice(0, 1));
      leave(wd);
      toast.mock.calls[0][1].run();
      expect(persist).not.toHaveBeenCalled();
    }
  });
});

describe('web dashboards page: after an app update (checkVersion)', () => {
  function setup({ version = '1.3.1' as unknown, started = '1.3.0' as unknown, fails = false, busy = {} as Record<string, unknown>, open = false, hidden = false } = {}) {
    const location = { reload: vi.fn() };
    const request = vi.fn(async () => { if (fails) throw new Error('restarting'); return { version }; });
    const wd = { setup: { appVersion: started }, current: busy.editing ? { editing: true } : null, reloadFrames: vi.fn() };
    const html = {};
    const page = { hidden, documentElement: html, fullscreenElement: busy.fullscreen ? (busy.fullscreen === 'page' ? html : {}) : null, querySelector: () => (open ? {} : null) };
    const check = new Function('wd', 'request', 'location', 'document', [fn('busyToReload'), `async ${fn('checkVersion')}`, 'return checkVersion;'].join('\n'))(wd, request, location, page);
    return { check, location, request, wd };
  }

  it('reloads the widgets\' frames instead, once per version, while the page is in full screen', async () => {
    const { check, location, wd } = setup({ busy: { fullscreen: 'page' } });
    await check();
    await check();
    expect(location.reload).not.toHaveBeenCalled();
    expect(wd.reloadFrames).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a widget is in full screen (a camera\'s live view)', { busy: { fullscreen: true } }],
    ['a dialog is open over the full screen page', { busy: { fullscreen: 'page' }, open: true }],
    ['the version is the same', { busy: { fullscreen: 'page' }, version: '1.3.0' }],
  ])('leaves the frames when %s', async (_what, opts) => {
    const { check, wd } = setup(opts);
    await check();
    expect(wd.reloadFrames).not.toHaveBeenCalled();
  });

  it('reloads when the app runs another version', async () => {
    const { check, location } = setup();
    await check();
    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the same version', { version: '1.3.0' }],
    ['a failed read', { fails: true }],
    ['an answer without a version', { version: '' }],
    ['someone editing', { busy: { editing: true } }],
    ['a dialog open', { open: true }],
    ['full screen', { busy: { fullscreen: true } }],
  ])('stays with %s', async (_what, opts) => {
    const { check, location } = setup(opts);
    await check();
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('asks nothing while hidden, or from a page started before it knew its version', async () => {
    for (const opts of [{ hidden: true }, { started: null }]) {
      const { check, request } = setup(opts);
      await check();
      expect(request).not.toHaveBeenCalled();
    }
  });
});

describe('web dashboards page: leaving an editor (leaveEditor)', () => {
  /** `back`: what a step back does to the page's address. */
  function setup(cameFrom: string, back: (location: { hash: string }) => void) {
    const location = { hash: '#/d/a/edit', replace: vi.fn((hash: string) => { location.hash = hash; }) };
    const history = { back: vi.fn(() => back(location)) };
    const leave = new Function('wd', 'location', 'history', `${constant('LEAVE_MS')}\n${fn('leaveEditor')}\nreturn leaveEditor;`)({ cameFrom }, location, history);
    return { leave, location, history };
  }

  it('steps back to the view it was opened from', async () => {
    vi.useFakeTimers();
    try {
      const { leave, location } = setup('#/d/a', (l) => { l.hash = '#/d/a'; });
      leave('#/d/a');
      await vi.advanceTimersByTimeAsync(1000);
      expect(location.hash).toBe('#/d/a');
      expect(location.replace).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves even when the step back was a widget frame's own", async () => {
    vi.useFakeTimers();
    try {
      const { leave, location, history } = setup('#/d/a', () => {});
      leave('#/d/a');
      await vi.advanceTimersByTimeAsync(1000);
      expect(history.back).toHaveBeenCalledTimes(1);
      expect(location.hash).toBe('#/d/a');
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the view's place when it wasn't opened from it", () => {
    const { leave, location, history } = setup('#/', () => {});
    leave('#/d/a');
    expect(history.back).not.toHaveBeenCalled();
    expect(location.replace).toHaveBeenCalledWith('#/d/a');
  });
});

describe("web dashboards page: a request that doesn't answer (fetchJson, wd.saved)", () => {
  function fetchJson(fetch: (url: string, init: RequestInit) => Promise<unknown>) {
    return new Function('fetch', 'wd', 'passwordLost', `async ${fn('fetchJson')}\nreturn fetchJson;`)(fetch, { key: 'k' }, () => {});
  }

  it('gives up after its time, so the saves queued behind it go on', async () => {
    vi.useFakeTimers();
    try {
      const hang = vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }));
      const asked = fetchJson(hang)('PUT', '/api/x', { a: 1 }, true, false, 30000);
      const caught = asked.catch((err: any) => err);
      await vi.advanceTimersByTimeAsync(30000);
      const err = await caught;
      expect(err.timedOut).toBe(true);
      expect(err.message).toBe('No answer in 30 s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers as before within its time, and sends no signal without one', async () => {
    const ok = vi.fn(async () => ({ status: 200, ok: true, text: async () => '{"id":"a"}' }));
    expect(await fetchJson(ok)('GET', '/api/x', undefined, true, false, 30000)).toEqual({ id: 'a' });
    await fetchJson(ok)('GET', '/api/homey', undefined, false);
    expect((ok.mock.calls[1] as any[])[1].signal).toBeUndefined();
  });

  it("lets Done leave after 5 s while a save hangs, and at once when it's in", async () => {
    const line = SOURCE.match(/\n\s*(wd\.saved = [^\n]*;)\n/)![1];
    vi.useFakeTimers();
    try {
      const wd: Record<string, any> = { saving: new Promise(() => {}) };
      new Function('wd', 'SAVE_WAIT_MS', line)(wd, 5000);
      let left = false;
      wd.saved().then(() => { left = true; });
      await vi.advanceTimersByTimeAsync(4999);
      expect(left).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(left).toBe(true);
      wd.saving = Promise.reject(new Error('failed'));
      await expect(wd.saved()).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('web dashboards page: trying again by itself (startAgain)', () => {
  function page({ hash = '', key = 'the-key' as string | null } = {}) {
    const on: Record<string, () => void> = {};
    const field = { value: '' };
    const show = (screen: string) => vi.fn((text?: string) => { wd.screen = text ? `${screen}: ${text}` : screen; wd.waiting = null; });
    const wd: any = { key, waiting: null, renderKey: show('key'), renderFailed: vi.fn(() => { wd.screen = 'failed'; wd.waiting = {}; }) };
    const loadAll = vi.fn(async () => {});
    const useCode = vi.fn(async (_code: string): Promise<unknown> => null);
    const codes = [hash || null];
    const from = SOURCE.indexOf('    let starting = 0;');
    const to = SOURCE.indexOf("    window.addEventListener('hashchange'", from);
    const every = vi.fn();
    const start = new Function('wd', 'root', 'setInterval', 'window', 'document', 'applyKiosk', 'pageScale', 'takeCode', 'useCode', 'loadAll', 'route', 'forgetKey', 'rejected', 'START_AGAIN_MS',
      `${SOURCE.slice(from, to)}\nreturn start;`)(
      wd, { querySelector: () => (wd.screen?.startsWith('key') ? field : null) }, every,
      { addEventListener: (event: string, act: () => void) => { on[event] = act; } },
      { hidden: false, addEventListener: (event: string, act: () => void) => { on[event] = act; }, documentElement: { classList: { toggle() {} }, style: { setProperty() {} } } },
      vi.fn(), () => 1, () => codes.shift() ?? null, useCode, loadAll, () => { wd.screen = 'shown'; wd.waiting = null; }, vi.fn(), () => 'rejected', 45e3);
    const tick = async (how = 'timer') => { (how === 'timer' ? every.mock.calls[0][0] : on[how])(); await new Promise(r => setTimeout(r)); };
    return { wd, start, loadAll, useCode, field, every, tick };
  }

  it('loads again on a timer, back online and back in view, until the page shows', async () => {
    const { wd, start, loadAll, every, tick } = page();
    loadAll.mockRejectedValue(new Error('offline'));
    await start();
    expect(wd.screen).toBe('failed');
    expect(every).toHaveBeenCalledWith(expect.any(Function), 45e3);
    for (const how of ['timer', 'online', 'visibilitychange']) await tick(how);
    expect(loadAll).toHaveBeenCalledTimes(4);
    loadAll.mockResolvedValue(undefined);
    await tick();
    expect(wd.screen).toBe('shown');
    await tick();
    expect(loadAll).toHaveBeenCalledTimes(5);
  });

  it('tries one at a time', async () => {
    const { start, loadAll, tick, wd } = page();
    loadAll.mockRejectedValueOnce(new Error('offline'));
    await start();
    loadAll.mockReturnValue(new Promise(() => {}));
    await tick();
    wd.waiting = {}; // still the failed screen
    await tick();
    expect(loadAll).toHaveBeenCalledTimes(2);
  });

  it("tries a screen's code again while that may help, not over something typed, and never a code that doesn't work", async () => {
    const { wd, start, useCode, field, tick } = page({ hash: 'ABCD-EFGH', key: null });
    useCode.mockResolvedValue({ text: 'loadFailed', passing: true });
    await start();
    expect(wd.screen).toBe('key: loadFailed');
    field.value = 'typing';
    await tick();
    expect(useCode).toHaveBeenCalledTimes(1);
    field.value = '';
    useCode.mockImplementation(async () => { wd.key = 'screen-key'; return null; });
    await tick();
    expect(useCode).toHaveBeenLastCalledWith('ABCD-EFGH');
    expect(wd.screen).toBe('shown');

    const wrong = page({ hash: 'ABCD-EFGH', key: null });
    wrong.useCode.mockResolvedValue({ text: 'screenCodeWrong', passing: false });
    await wrong.start();
    await wrong.tick();
    expect(wrong.useCode).toHaveBeenCalledTimes(1);
    expect(wrong.wd.screen).toBe('key: screenCodeWrong');
  });

  it('opens with the key it has when the code only failed in passing', async () => {
    const { wd, start, useCode } = page({ hash: 'ABCD-EFGH' });
    useCode.mockResolvedValue({ text: 'loadFailed', passing: true });
    await start();
    expect(wd.screen).toBe('shown');
  });
});

describe("web dashboards page: Homey's list of other apps' widgets (loadAll)", () => {
  function page(list: Promise<unknown>) {
    const wd: any = { setup: { language: 'en' } };
    const loadAll = new Function('wd', 'homeyRequest', 'loadSetup', 'REQUEST_MS', 'FOREIGN_WAIT_MS', 'setTimeout', 'appWidget', 'foreignType',
      `${fn('takeForeign')}\nasync ${fn('loadAll')}\nreturn loadAll;`)(
      wd, () => list, async () => {}, 30e3, 4e3, (done: (v: unknown) => void, _ms: number, v: unknown) => setTimeout(done, 5, v), (id: string) => (id.includes(':') ? { appId: 'x' } : null), (w: any) => w.id);
    return { wd, loadAll };
  }

  it("shows the page without it when it doesn't come, and takes it when it does", async () => {
    let answer!: (v: unknown) => void;
    const { wd, loadAll } = page(new Promise((r) => { answer = r; }));
    await loadAll();
    expect([wd.foreign.size, wd.foreignState]).toEqual([0, 'failed']);
    answer({ a: { id: 'homey:app:com.other:clock' } });
    await new Promise(r => setTimeout(r));
    expect([wd.foreign.size, wd.foreignState]).toEqual([1, 'ok']);
  });

  it('takes one that comes in time, and still signs out for a key turned down', async () => {
    const { wd, loadAll } = page(Promise.resolve({ a: { id: 'homey:app:com.other:clock' } }));
    await loadAll();
    expect(wd.foreignState).toBe('ok');
    const refused = Promise.reject(Object.assign(new Error('no'), { unauthorized: true }));
    await expect(page(refused).loadAll()).rejects.toThrow('no');
  });
});

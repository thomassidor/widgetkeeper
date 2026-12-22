// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * The app settings page, its script run unchanged against a stand-in for its routes and app settings (the strings are
 * their keys, tokens as JSON). `routes(method, path, body)` answers a call; anything else answers `{}`.
 */
function loadPage(routes: (method: string, path: string, body: any) => any, settings: Record<string, any> = {}) {
  const html = readFileSync('settings/index.html', 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script type="text/javascript">', html.indexOf('<body>')));
  const script = html.slice(html.indexOf('function onHomeyReady'), html.lastIndexOf('</script>'));
  // The cards come from the shared script (`settings/app-settings.js`), loaded first as the page's <head> does.
  new Function(readFileSync('settings/app-settings.js', 'utf8'))();
  const calls: any[] = [];
  const Homey = {
    __: (k: string, tokens?: any) => `${k.replace('settings.', '')}${tokens ? JSON.stringify(tokens) : ''}`,
    get: (k: string, cb: any) => cb(null, settings[k]),
    ready: () => {},
    set: (k: string, v: any, cb: any) => { settings[k] = v; cb(null); },
    api: (method: string, path: string, body: any, cb: any) => {
      calls.push([method, path, body]);
      cb(null, routes(method, path, body) ?? {});
    },
  };
  new Function('Homey', `${script}\nonHomeyReady(Homey);`)(Homey);
  const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
  const typeIn = (id: string, v: string) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); };
  const click = (id: string) => ($(id) as unknown as HTMLButtonElement).click();
  return { calls, $, typeIn, click };
}

it('Keypad codes: adds, changes with the current code, and removes with a second tap', () => {
  let codes: any[] = [];
  const { calls, $, typeIn, click } = loadPage((method, path, body) => {
    if (path === '/keypad-codes' && method === 'GET') return { codes };
    if (path === '/keypad-codes' && method === 'POST') { codes = [...codes, { id: 'a1', name: body.name, digits: body.code.length }]; return { ok: true, codes }; }
    if (path.startsWith('/keypad-codes/') && method === 'PUT') {
      if (body.current !== '4711') return { ok: false, reason: 'wrongCode' };
      codes = codes.map(c => ({ ...c, digits: body.code.length })); return { ok: true, codes };
    }
    if (path.startsWith('/keypad-codes/') && method === 'DELETE') { codes = []; return { ok: true, codes }; }
  });
  expect($('kpLine').textContent).toBe('kpNone');
  // The form opens on Add code, in place of the button.
  expect([$('kpForm').hidden, $('kpActions').hidden]).toEqual([true, false]);
  click('kpNew');
  expect([$('kpForm').hidden, $('kpActions').hidden]).toEqual([false, true]);
  typeIn('kpName', 'Alarm');
  typeIn('kpCode', '47a11');
  expect($('kpCode').value).toBe('4711');
  expect($('kpSave').disabled).toBe(true);
  typeIn('kpAgain', '4712');
  click('kpSave');
  expect($('kpStatus').textContent).toBe('kpMismatch');
  typeIn('kpAgain', '4711');
  click('kpSave');
  expect(calls.at(-1)).toEqual(['POST', '/keypad-codes', { name: 'Alarm', code: '4711' }]);
  expect(document.querySelector('#kpList li')!.textContent).toBe('AlarmkpDigits{"n":4}kpChangekpRemove');
  expect($('kpStatus').textContent).toBe('kpAdded');
  expect([$('kpForm').hidden, $('kpLine').textContent]).toEqual([true, 'Alarm']);
  // Change: the current code, then new digits twice.
  (document.querySelectorAll('#kpList button')[0] as HTMLButtonElement).click();
  expect([$('kpForm').hidden, $('kpNameGroup').hidden, $('kpCurrentGroup').hidden, $('kpChanging').textContent]).toEqual([false, true, false, 'kpChanging{"name":"Alarm"}']);
  typeIn('kpCurrent', '0000'); typeIn('kpCode', '246810'); typeIn('kpAgain', '246810');
  click('kpSave');
  expect($('kpStatus').textContent).toBe('kpWrong');
  typeIn('kpCurrent', '4711');
  click('kpSave');
  expect(calls.at(-1)).toEqual(['PUT', '/keypad-codes/a1', { current: '4711', code: '246810' }]);
  expect(document.querySelector('#kpList li')!.textContent).toContain('kpDigits{"n":6}');
  expect([$('kpForm').hidden, $('kpNameGroup').hidden]).toEqual([true, false]);
  // Remove: a second tap.
  const remove = () => document.querySelectorAll('#kpList button')[1] as HTMLButtonElement;
  remove().click();
  expect(remove().textContent).toBe('kpRemoveAgain');
  remove().click();
  expect(calls.at(-1)).toEqual(['DELETE', '/keypad-codes/a1', null]);
  expect($('kpLine').textContent).toBe('kpNone');
  expect($('kpStatus').textContent).toBe('kpRemoved');
});

it('Keypad codes: adding another takes one of the codes already made', () => {
  let codes: any[] = [{ id: 'a1', name: 'Alarm', digits: 4 }];
  const { calls, $, typeIn, click } = loadPage((method, path, body) => {
    if (path === '/keypad-codes' && method === 'GET') return { codes };
    if (path === '/keypad-codes' && method === 'POST') {
      if (body.current !== '4711') return { ok: false, reason: 'wrongCode' };
      codes = [...codes, { id: 'b2', name: body.name, digits: body.code.length }]; return { ok: true, codes };
    }
    if (path.startsWith('/keypad-codes/') && method === 'DELETE') { codes = []; return { ok: true, codes }; }
  });
  click('kpNew');
  expect([$('kpCurrentGroup').hidden, $('kpCurrent').placeholder]).toEqual([false, 'kpExisting']);
  typeIn('kpName', 'Kids'); typeIn('kpCode', '2580'); typeIn('kpAgain', '2580');
  expect($('kpSave').disabled).toBe(true); // not without a code
  typeIn('kpCurrent', '1111');
  click('kpSave');
  expect($('kpStatus').textContent).toBe('kpNotACode');
  typeIn('kpCurrent', '4711');
  click('kpSave');
  expect(calls.at(-1)).toEqual(['POST', '/keypad-codes', { name: 'Kids', code: '2580', current: '4711' }]);
  expect($('kpLine').textContent).toBe('Alarm, Kids');
  // A row's Change asks for its current one, by that name.
  (document.querySelectorAll('#kpList button')[0] as HTMLButtonElement).click();
  expect([$('kpCurrentGroup').hidden, $('kpCurrent').placeholder]).toEqual([false, 'kpCurrent']);
  // With every code removed, the next is the first again and takes none.
  $('kpCancel').click();
  const remove = () => document.querySelectorAll('#kpList button')[1] as HTMLButtonElement;
  remove().click(); remove().click();
  click('kpNew');
  expect($('kpCurrentGroup').hidden).toBe(true);
});

it('API key: the field without a key, Replace key and Remove with one; the line says which', () => {
  let set = false;
  const { calls, $, typeIn, click } = loadPage((method, path, body) => {
    if (path === '/variables-key' && method === 'GET') return { set };
    if (path === '/variables-key' && method === 'PUT') { set = !!body.key; return { ok: true, variables: true, flows: true }; }
  });
  expect([$('varLine').textContent, $('varLine').classList.contains('ok'), $('varState').hidden]).toEqual(['varLineNone', false, false]);
  expect([$('varForm').hidden, $('varActions').hidden, $('varCancel').hidden]).toEqual([false, true, true]);
  typeIn('varKey', ' k1 ');
  click('varSave');
  expect(calls.at(-1)).toEqual(['GET', '/variables-key', null]);
  expect(calls.at(-2)).toEqual(['PUT', '/variables-key', { key: 'k1' }]);
  expect([$('varLine').textContent, $('varLine').classList.contains('ok'), $('varState').hidden]).toEqual(['varIsSet', true, true]);
  expect([$('varForm').hidden, $('varActions').hidden]).toEqual([true, false]);
  // Replace key opens the field with Cancel; Cancel empties and closes it.
  click('varReplace');
  expect([$('varForm').hidden, $('varActions').hidden, $('varCancel').hidden]).toEqual([false, true, false]);
  typeIn('varKey', 'k2');
  click('varCancel');
  expect([$('varForm').hidden, $('varKey').value]).toEqual([true, '']);
  click('varRemove');
  expect(calls.at(-2)).toEqual(['PUT', '/variables-key', { key: '' }]);
  expect([$('varLine').textContent, $('varForm').hidden, $('varStatus').textContent]).toEqual(['varLineNone', false, 'varRemoved']);
});

it('Web dashboards: the line, the password form for a new one or the current one only, Diagnostics read once opened', () => {
  let password = true;
  const { calls, $, typeIn, click } = loadPage((method, path, body) => {
    if (path === '/web/password' && method === 'GET') return { set: password };
    if (path === '/web/password' && method === 'PUT') {
      if (body.current !== 'old-one!') return { ok: false, reason: 'wrong' };
      password = !!body.password; return { ok: true };
    }
    if (path === '/web/address') return { url: 'http://192.168.1.20/app/x/settings/dashboard.html' };
    if (path.startsWith('/diagnostics')) return { app: 'x', devices: [{ id: 'd1', name: 'Lamp' }] };
  }, { webDashboardsEnabled: true, webRemoteAccess: false });
  expect($('webLine').textContent).toBe('webLineHome · webLinePassword');
  expect(($('webOn').querySelector('.web-address') as HTMLElement).hidden).toBe(false);
  click('webRemote');
  expect($('webLine').textContent).toBe('webLineAway · webLinePassword');
  // Change password: the current one and a new one.
  expect([$('pwSet').textContent, $('pwRemove').hidden, $('pwState').hidden, $('pwForm').hidden]).toEqual(['webPasswordChange', false, false, true]);
  click('pwSet');
  expect([$('pwForm').hidden, $('pwActions').hidden, $('pwCurrentGroup').hidden, $('pwNewGroup').hidden, $('pwSave').textContent]).toEqual([false, true, false, false, 'webPasswordSave']);
  typeIn('webPassword', 'new-one!');
  expect($('pwSave').disabled).toBe(true);
  typeIn('pwCurrent', 'wrong');
  click('pwSave');
  expect($('pwStatus').textContent).toBe('webPasswordWrong');
  typeIn('pwCurrent', 'old-one!');
  click('pwSave');
  expect(calls.find(c => c[0] === 'PUT')).toEqual(['PUT', '/web/password', { password: 'new-one!', current: 'wrong' }]);
  expect(calls.filter(c => c[0] === 'PUT').at(-1)).toEqual(['PUT', '/web/password', { password: 'new-one!', current: 'old-one!' }]);
  expect([$('pwForm').hidden, $('pwStatus').textContent]).toEqual([true, 'webPasswordSaved']);
  // Remove password: the current one only.
  click('pwRemove');
  expect([$('pwCurrentGroup').hidden, $('pwNewGroup').hidden, $('pwSave').textContent]).toEqual([false, true, 'webPasswordRemove']);
  typeIn('pwCurrent', 'old-one!');
  click('pwSave');
  expect(calls.filter(c => c[0] === 'PUT').at(-1)).toEqual(['PUT', '/web/password', { password: '', current: 'old-one!' }]);
  expect([$('pwSet').textContent, $('pwRemove').hidden, $('pwState').hidden, $('webLine').textContent]).toEqual(['webPasswordSave', true, true, 'webLineAway']);
  // Turned off, the line says so.
  click('webEnabled');
  expect([$('webLine').textContent, $('webOn').hidden]).toEqual(['webLineOff', true]);
  // Diagnostics: not read until its card opens.
  expect(calls.some(c => c[1].startsWith('/diagnostics'))).toBe(false);
  const card = $('diagCard') as unknown as HTMLDetailsElement;
  card.open = true;
  card.dispatchEvent(new Event('toggle'));
  expect(calls.filter(c => c[1].startsWith('/diagnostics')).length).toBe(1);
  expect(($('device') as unknown as HTMLSelectElement).options.length).toBe(2);
});

it('Names: the line, the separator only for its two choices, what it applies to, the examples; each change saved at once', () => {
  let stored: { mode: string, separator: string, apply?: string[] } = { mode: 'full', separator: '|' }; // stored before the checkboxes
  let fail = false; // an answer without ok
  const names = ['Bed | Bedroom', 'Ceiling lamp | Kitchen', 'Hall'];
  const answer = () => {
    const shown = names.map(name => [name, stored.mode === 'before' && name.includes(stored.separator) ? name.split(stored.separator)[0].trim() : name]);
    const changed = shown.filter(([name, s]) => name !== s).map(([name, s]) => ({ name, shown: s }));
    return { ...stored, examples: changed, changed: changed.length, total: names.length };
  };
  const { calls, $ } = loadPage((method, path, body) => {
    if (path !== '/device-names') return undefined;
    if (method === 'GET') return answer();
    if (fail) return null;
    if (body.separator === '') return { ok: false, reason: 'separator' };
    stored = { mode: body.mode, separator: body.separator ?? stored.separator, apply: body.apply ?? stored.apply };
    return { ok: true, ...answer() };
  });
  const select = $('namesMode') as unknown as HTMLSelectElement;
  const box = (id: string) => $(id) as unknown as HTMLInputElement;
  const ticked = () => ['namesDevices', 'namesRooms', 'namesFlows'].map(id => box(id).checked);
  const examples = () => [...document.querySelectorAll('#namesExamples li')].map(li => li.textContent);
  // A setting without `apply` is devices only; with full names there's nothing to tick.
  expect([$('namesLine').textContent, select.value, select.disabled, $('namesSepGroup').hidden, $('namesApplyGroup').hidden, ticked(), $('namesCount').hidden, examples()])
    .toEqual(['namesFull', 'full', false, true, true, [true, false, false], true, []]);
  select.value = 'before';
  select.dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'before', separator: '|', apply: ['devices'] }]);
  expect([$('namesLine').textContent, $('namesSepGroup').hidden, $('namesApplyGroup').hidden, $('namesRoomOnly').hidden, $('namesCount').textContent, examples()]).toEqual([
    'namesBeforeLine{"separator":"|"} · namesDevices', false, false, true, 'namesChanged{"changed":2,"total":3}',
    ['Bed | Bedroom → Bed', 'Ceiling lamp | Kitchen → Ceiling lamp'],
  ]);
  // Ticking rooms and Flows saves at once, and the line names them.
  box('namesRooms').checked = true;
  box('namesRooms').dispatchEvent(new Event('change'));
  box('namesFlows').checked = true;
  box('namesFlows').dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'before', separator: '|', apply: ['devices', 'rooms', 'flows'] }]);
  expect([$('namesLine').textContent, ticked()]).toEqual(['namesBeforeLine{"separator":"|"} · namesDevices, namesRooms, namesFlows', [true, true, true]]);
  // A separator no name has: no examples, and the line says so.
  $('namesSep').value = ' - ';
  $('namesSep').dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'before', separator: ' - ', apply: ['devices', 'rooms', 'flows'] }]);
  expect([$('namesCount').textContent, examples()]).toEqual(['namesNoneSep{"separator":" - "}', []]);
  // An emptied one isn't sent: the stored one comes back.
  const sent = calls.length;
  $('namesSep').value = '';
  $('namesSep').dispatchEvent(new Event('change'));
  expect([calls.length, $('namesSep').value, $('namesStatus').textContent]).toEqual([sent, ' - ', 'namesSepNeeded']);
  // Last word has no separator.
  select.value = 'lastWord';
  select.dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'lastWord', separator: ' - ', apply: ['devices', 'rooms', 'flows'] }]);
  expect([$('namesLine').textContent, $('namesSepGroup').hidden, $('namesStatus').textContent]).toEqual(['namesLastWord · namesDevices, namesRooms, namesFlows', true, '']);
  // Nor has Without the room name, which only shortens devices: the line says so, and a hint under the boxes.
  select.value = 'room';
  select.dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'room', separator: ' - ', apply: ['devices', 'rooms', 'flows'] }]);
  expect([$('namesLine').textContent, $('namesSepGroup').hidden, $('namesRoomOnly').hidden, $('namesCount').textContent])
    .toEqual(['namesRoom · namesDevices', true, false, 'namesNone']);
  // Nothing ticked: every name whole.
  for (const id of ['namesDevices', 'namesRooms', 'namesFlows']) {
    box(id).checked = false;
    box(id).dispatchEvent(new Event('change'));
  }
  expect(calls.at(-1)).toEqual(['PUT', '/device-names', { mode: 'room', separator: ' - ', apply: [] }]);
  expect($('namesLine').textContent).toBe('namesFull');
  // A save that fails puts the choice back and says why; only a refused separator says to type one.
  fail = true;
  box('namesFlows').checked = true;
  box('namesFlows').dispatchEvent(new Event('change'));
  expect([box('namesFlows').checked, $('namesStatus').textContent]).toEqual([false, 'namesFailed{"error":"{}"}']);
});

it('Time format: the line and the choice, saved at once; put back when saving fails', () => {
  let stored = 'auto';
  let fail = false;
  const { calls, $ } = loadPage((method, path, body) => {
    if (path !== '/time-format') return undefined;
    if (method === 'GET') return { timeFormat: stored };
    if (fail) return { ok: false };
    stored = body.timeFormat;
    return { ok: true, timeFormat: stored };
  });
  const select = $('timeFormat') as unknown as HTMLSelectElement;
  expect([$('timeLine').textContent, select.value, select.disabled]).toEqual(['timeAuto', 'auto', false]);
  select.value = '12';
  select.dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/time-format', { timeFormat: '12' }]);
  expect([$('timeLine').textContent, select.value]).toEqual(['time12', '12']);
  fail = true;
  select.value = '24';
  select.dispatchEvent(new Event('change'));
  expect([$('timeLine').textContent, select.value, select.disabled]).toEqual(['time12', '12', false]);
});

it('Temperature: the line says what Automatic shows, the choice saved at once; put back when saving fails', () => {
  let stored = 'auto';
  let fail = false;
  const shown = () => (stored === 'auto' ? 'f' : stored);
  const { calls, $ } = loadPage((method, path, body) => {
    if (path !== '/temperature-unit') return undefined;
    if (method === 'GET') return { temperatureUnit: stored, shown: shown(), homey: 'f' };
    if (fail) return { ok: false };
    stored = body.temperatureUnit;
    return { ok: true, temperatureUnit: stored, shown: shown() };
  });
  const select = $('temperatureUnit') as unknown as HTMLSelectElement;
  expect([$('tempLine').textContent, select.value, select.disabled]).toEqual(['tempAutoLine{"unit":"°F"}', 'auto', false]);
  select.value = 'c';
  select.dispatchEvent(new Event('change'));
  expect(calls.at(-1)).toEqual(['PUT', '/temperature-unit', { temperatureUnit: 'c' }]);
  expect([$('tempLine').textContent, select.value]).toEqual(['°C', 'c']);
  fail = true;
  select.value = 'f';
  select.dispatchEvent(new Event('change'));
  expect([$('tempLine').textContent, select.value, select.disabled]).toEqual(['°C', 'c', false]);
});

it('Screens and browsers: adds one with a key, shows its code and address once, gives one a new code and removes one', () => {
  let screens: any[] = [{ id: 's0', name: 'Hall', created: 1, used: 0, needsPassword: true }];
  const { calls, $, typeIn, click } = loadPage((method, path, body) => {
    if (path === '/web/password') return { set: true };
    if (path === '/web/address') return { url: 'http://192.168.1.20/app/x/settings/dashboard.html', remoteUrl: 'https://h.connect.athom.com/app/x/settings/dashboard.html' };
    if (path === '/web/screens' && method === 'GET') return { screens };
    if (path === '/web/screens' && method === 'POST') {
      if (body.current !== 'correct horse') return { ok: false, reason: 'wrong' };
      screens = [...screens, { id: 's1', name: body.name, created: 2, used: 0, needsPassword: false }];
      return { ok: true, id: 's1', code: 'ABCD-EFGH', devices: false, screens };
    }
    if (path === '/web/screens/s0' && method === 'PUT') {
      screens = screens.map(s => ({ ...s, needsPassword: false }));
      return { ok: true, id: 's0', code: 'JKMN-PQRS', devices: true, screens };
    }
    if (path.startsWith('/web/screens/') && method === 'DELETE') { screens = screens.filter(s => `/web/screens/${s.id}` !== path); return { ok: true, screens }; }
  }, { webDashboardsEnabled: true });
  return Promise.resolve().then(() => {
    expect(document.querySelector('#scrList li')!.textContent).toBe('HallwebScreenNeedsPasswordwebScreenNewCodekpRemove');
    // Add: the steps, a name, the key and (a password is set) the current password.
    click('scrNew');
    expect([$('scrForm').hidden, $('scrNameGroup').hidden, $('scrCurrentGroup').hidden, $('scrSave').disabled]).toEqual([false, false, false, true]);
    expect([...document.querySelectorAll('#scrForm .steps > li')]).toHaveLength(3);
    typeIn('scrName', 'Kitchen');
    typeIn('scrKey', 'the-key');
    expect($('scrSave').disabled).toBe(true);
    typeIn('scrCurrent', 'nope');
    click('scrSave');
    expect($('scrStatus').textContent).toBe('webPasswordWrong');
    typeIn('scrCurrent', 'correct horse');
    click('scrSave');
    expect(calls.at(-1)).toEqual(['POST', '/web/screens', { name: 'Kitchen', key: 'the-key', current: 'correct horse' }]);
    expect([$('scrForm').hidden, $('scrShown').hidden, $('scrShownTitle').textContent, $('scrCode').textContent, $('scrNoDevices').hidden])
      .toEqual([true, false, 'webScreenAdded{"name":"Kitchen"}', 'ABCD-EFGH', false]);
    // The home address with the code (remote access is off, so not the away one).
    expect([...document.querySelectorAll('#scrAddresses .web-url')].map(n => n.textContent))
      .toEqual(['http://192.168.1.20/app/x/settings/dashboard.html#code=ABCD-EFGH']);
    expect(document.querySelectorAll('#scrList li')).toHaveLength(2);
    // Done takes the code off the page.
    click('scrDone');
    expect([$('scrShown').hidden, $('scrCode').textContent, $('scrActions').hidden]).toEqual([true, '', false]);
    // New code: the key again (never the stored one) and the current password, not the name.
    (document.querySelectorAll('#scrList li')[0].querySelector('button') as HTMLButtonElement).click();
    expect([$('scrNameGroup').hidden, $('scrRenewing').textContent, $('scrSave').textContent]).toEqual([true, 'webScreenRenewing{"name":"Hall"}', 'webScreenNewCode']);
    typeIn('scrCurrent', 'correct horse');
    expect($('scrSave').disabled).toBe(true);
    typeIn('scrKey', 'hall-key');
    click('scrSave');
    expect(calls.at(-1)).toEqual(['PUT', '/web/screens/s0', { key: 'hall-key', current: 'correct horse' }]);
    expect([$('scrShownTitle').textContent, $('scrCode').textContent, $('scrNoDevices').hidden]).toEqual(['webScreenRenewed{"name":"Hall"}', 'JKMN-PQRS', true]);
    click('scrDone');
    // Remove: a second tap.
    const remove = () => document.querySelectorAll('#scrList li')[0].querySelectorAll('button')[1] as HTMLButtonElement;
    remove().click();
    expect(remove().textContent).toBe('kpRemoveAgain');
    remove().click();
    expect(calls.at(-1)).toEqual(['DELETE', '/web/screens/s0', null]);
    expect(document.querySelectorAll('#scrList li')).toHaveLength(1);
    expect($('scrStatus').textContent).toBe('webScreenRemoved');
  });
});

it("Screens and browsers: says which screen needs a new code, for its password or its key", () => {
  const screen = (name: string, extra: object) => ({ id: name, name, created: 1, used: 0, needsPassword: false, needsKey: false, dashboard: null, ...extra });
  loadPage((_method, path) => {
    if (path === '/web/password') return { set: false };
    if (path === '/web/address') return { url: 'http://192.168.1.20/app/x/settings/dashboard.html', remoteUrl: null };
    if (path === '/web/screens') return { screens: [screen('Hall', {}), screen('Kitchen', { needsKey: true }), screen('Bath', { needsPassword: true })], dashboards: [] };
  }, { webDashboardsEnabled: true });
  return Promise.resolve().then(() => {
    const flagged = [...document.querySelectorAll('#scrList li')].map(li => li.textContent!.includes('webScreenNeedsPassword'));
    expect(flagged).toEqual([false, true, true]);
  });
});

it("Screens and browsers: each screen's Opens on, saved on change", () => {
  let screens: any[] = [{ id: 's0', name: 'Hall', created: 1, used: 0, needsPassword: false, dashboard: 'gone' }];
  const dashboards = [{ id: 'k', name: 'Kitchen' }, { id: 'e', name: 'Energy' }];
  const { calls, $ } = loadPage((method, path, body) => {
    if (path === '/web/password') return { set: false };
    if (path === '/web/address') return { url: 'http://192.168.1.20/app/x/settings/dashboard.html', remoteUrl: null };
    if (path === '/web/screens' && method === 'GET') return { screens, dashboards };
    if (path === '/web/screens/s0/dashboard') {
      if (body.dashboard === 'e') return { ok: false, reason: 'dashboard' };
      screens = [{ ...screens[0], dashboard: body.dashboard }];
      return { ok: true, screens };
    }
    return undefined;
  });
  const select = () => document.querySelector<HTMLSelectElement>('#scrList .scr-opens')!;
  return Promise.resolve().then(() => {
    // A dashboard deleted since reads as the front page.
    expect([...select().options].map(o => o.textContent)).toEqual(['webScreenOpensFront', 'webScreenOpensDashboard{"name":"Kitchen"}', 'webScreenOpensDashboard{"name":"Energy"}']);
    expect(select().value).toBe('');
    select().value = 'k';
    select().dispatchEvent(new Event('change'));
    expect(calls.at(-1)).toEqual(['PUT', '/web/screens/s0/dashboard', { dashboard: 'k' }]);
    expect(select().value).toBe('k');
    // Refused (deleted meanwhile): back as it was, and why.
    select().value = 'e';
    select().dispatchEvent(new Event('change'));
    expect([select().value, $('scrStatus').textContent]).toEqual(['k', 'webScreenOpensGone']);
    select().value = '';
    select().dispatchEvent(new Event('change'));
    expect(calls.at(-1)).toEqual(['PUT', '/web/screens/s0/dashboard', { dashboard: null }]);
  });
});

it('Updates: the Timeline switch is on unless turned off, saved at once, and the line says which', () => {
  const settings: Record<string, any> = {};
  const { $, click } = loadPage(() => undefined, settings);
  expect([$('updTimeline').checked, $('updTimeline').disabled, $('updLine').textContent, $('updLine').classList.contains('ok')])
    .toEqual([true, false, 'updLineOn', true]);
  click('updTimeline');
  expect([settings.timelineUpdates, $('updLine').textContent, $('updLine').classList.contains('ok')]).toEqual([false, 'updLineOff', false]);
  const off = loadPage(() => undefined, { timelineUpdates: false });
  expect([off.$('updTimeline').checked, off.$('updLine').textContent]).toEqual([false, 'updLineOff']);
});

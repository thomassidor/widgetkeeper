import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CalendarService from '../lib/CalendarService.js';
import FrameCheck from '../lib/frameCheck.js';
import JsonFeedService from '../lib/JsonFeedService.js';
import PopupService from '../lib/PopupService.js';
import Secrets from '../lib/secrets.js';
import { fetchAddress, fetchProblem, sameSite, splitAddress } from '../lib/typedAddress.js';
import { fakeApi, fakeHomey } from './helpers/fakeHomey.js';

vi.unmock('../lib/httpFetch.js');

const basic = (text: string) => `Basic ${Buffer.from(text).toString('base64')}`;
const signal = () => AbortSignal.timeout(5000);

const servers: Server[] = [];
/** A real server (node-fetch is what follows redirects): its port, and the requests it got. */
async function serve(answer: (req: IncomingMessage, res: ServerResponse) => void) {
  const got: IncomingMessage[] = [];
  const server = createServer((req, res) => { got.push(req); answer(req, res); });
  servers.push(server);
  await new Promise<void>(r => { server.listen(0, '127.0.0.1', r); });
  return { port: (server.address() as AddressInfo).port, got };
}
const redirect = (to: string) => (_req: IncomingMessage, res: ServerResponse) => { res.writeHead(302, { location: to }).end(); };
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });

describe('splitAddress', () => {
  it('takes the user and password out, decoded, as a header', () => {
    expect(splitAddress('http://admin:hunter2@192.168.1.5/snap.jpg?ch=1')).toEqual({ url: 'http://192.168.1.5/snap.jpg?ch=1', auth: basic('admin:hunter2') });
    expect(splitAddress('https://me%40home.dk:p%3Aa%2Fs%C3%A6@cloud.example/cal')).toEqual({ url: 'https://cloud.example/cal', auth: basic('me@home.dk:p:a/sæ') });
    expect(splitAddress('http://user@cam.local/')).toEqual({ url: 'http://cam.local/', auth: basic('user:') });
    expect(splitAddress('http://a:50%@cam.local/').auth).toBe(basic('a:50%')); // broken encoding: as typed
    expect(splitAddress('https://cloud.example/cal')).toEqual({ url: 'https://cloud.example/cal', auth: null });
  });
});

describe('sameSite', () => {
  it('is the origin, or its https', () => {
    expect(sameSite('https://a.example/x', 'https://a.example/y?z')).toBe(true);
    expect(sameSite('http://a.example/x', 'https://a.example/x')).toBe(true);
    expect(sameSite('https://a.example/x', 'http://a.example/x')).toBe(false);
    expect(sameSite('https://a.example/', 'https://b.a.example/')).toBe(false);
    expect(sameSite('http://192.168.1.5/', 'http://192.168.1.5:8080/')).toBe(false);
    expect(sameSite('http://192.168.1.5:8080/', 'https://192.168.1.5:8080/')).toBe(false);
  });
});

describe('fetchAddress', () => {
  it('sends the user and password as Authorization, unless a header of the user says another', async () => {
    const { port, got } = await serve((_req, res) => { res.end('ok'); });
    await fetchAddress(`http://admin:hunter2@127.0.0.1:${port}/a`, { signal: signal() });
    await fetchAddress(`http://admin:hunter2@127.0.0.1:${port}/a`, { secret: [['authorization', 'Bearer x']], signal: signal() });
    await fetchAddress(`http://127.0.0.1:${port}/a`, { headers: { Accept: 'a/b' }, secret: [['accept', 'c/d']], signal: signal() });
    expect(got.map(r => [r.url, r.headers.authorization])).toEqual([['/a', basic('admin:hunter2')], ['/a', 'Bearer x'], ['/a', undefined]]);
    expect(got[2].headers.accept).toBe('c/d');
  });

  it("doesn't take the user and password along to another origin", async () => {
    const b = await serve((_req, res) => { res.end('ok'); });
    const a = await serve(redirect(`http://127.0.0.1:${b.port}/next`));
    expect((await fetchAddress(`http://admin:hunter2@127.0.0.1:${a.port}/`, { signal: signal() })).status).toBe(200);
    expect(a.got[0].headers.authorization).toBe(basic('admin:hunter2'));
    expect(b.got[0].headers.authorization).toBeUndefined();
  });

  it("keeps secret headers through its own site's redirects and drops them for good on the way to another", async () => {
    const secret: [string, string][] = [['X-Api-Key', 'SECRET'], ['Authorization', 'Bearer S2']];
    let back = 0;
    const b = await serve((_req, res) => { res.writeHead(307, { location: `http://127.0.0.1:${back}/last` }).end(); });
    const a = await serve((req, res) => {
      if (req.url === '/last') res.end('ok');
      else redirect(req.url === '/' ? '/moved' : `http://127.0.0.1:${b.port}/`)(req, res);
    });
    back = a.port;
    const res = await fetchAddress(`http://127.0.0.1:${a.port}/`, { headers: { Accept: 'application/json' }, secret, signal: signal() });
    expect(await res.text()).toBe('ok');
    expect(a.got.map(r => [r.url, r.headers['x-api-key'], r.headers.authorization])).toEqual([
      ['/', 'SECRET', 'Bearer S2'], ['/moved', 'SECRET', 'Bearer S2'], ['/last', undefined, undefined],
    ]);
    expect(b.got[0].headers).toMatchObject({ accept: 'application/json' });
    expect([b.got[0].headers['x-api-key'], b.got[0].headers.authorization]).toEqual([undefined, undefined]);
  });

  it('gives up on a loop of redirects, and on one to something else than http(s)', async () => {
    const loop = await serve(redirect('/again'));
    const secret: [string, string][] = [['X-Api-Key', 'SECRET']];
    const why = (port: number) => fetchAddress(`http://127.0.0.1:${port}/`, { secret, signal: signal() }).catch(fetchProblem);
    expect(await why(loop.port)).toBe('Could not connect (TOO_MANY_REDIRECTS)');
    expect(loop.got).toHaveLength(11);
    expect(await why((await serve(redirect('file:///etc/passwd'))).port)).toBe('Could not connect (BAD_REDIRECT)');
  });
});

describe('fetchProblem', () => {
  it("says a time-out or the system's code, never the error's own text", async () => {
    expect(fetchProblem(new DOMException('http://a:b@c/', 'TimeoutError'))).toBe('Timed out');
    expect(fetchProblem(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }))).toBe('Could not connect (ENOTFOUND)');
    expect(fetchProblem(new TypeError('Request cannot be constructed from a URL that includes credentials: http://a:b@c/'))).toBe('Could not connect');
    expect(await fetchAddress('http://a:hunter2@127.0.0.1:1/', { signal: signal() }).catch(fetchProblem)).toMatch(/^Could not connect( \([A-Z]+\))?$/);
  });
});

describe('an address with a user and password', () => {
  it("is read as a popup's picture, a JSON feed and a calendar", async () => {
    const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:x\r\nX-WR-CALNAME:Family\r\nEND:VCALENDAR\r\n';
    const { port, got } = await serve((req, res) => {
      if (req.headers.authorization !== basic('admin:hunter2')) res.writeHead(401).end();
      else if (req.url === '/snap.png') res.writeHead(200, { 'content-type': 'image/png' }).end('png');
      else res.end(req.url === '/cal.ics' ? ics : '{"a":1}');
    });
    const at = (path: string) => `http://admin:hunter2@127.0.0.1:${port}${path}`;
    const homey = fakeHomey(fakeApi());
    const popups = new PopupService(homey, { cameras: {} as any, web: { list: () => [] } as any }, vi.fn());
    await popups.show({ target: 'all', text: 'Door', seconds: 5, picture: { url: at('/snap.png') } });
    expect(await popups.imageFromSession(popups.all().popups[0].id)).toEqual({ type: 'image/png', data: Buffer.from('png').toString('base64') });
    popups.stop();
    const feeds = new JsonFeedService(homey, vi.fn(), () => {}, { secrets: Secrets.for(homey) });
    expect(await feeds.data(feeds.save({ name: 'W', url: at('/now.json') }).id)).toEqual({ a: 1 });
    expect(await new CalendarService(homey, vi.fn()).feed(at('/cal.ics'))).toMatchObject({ name: 'Family' });
    expect(got).toHaveLength(3);
  });

  it('is never logged when it fails, nor said by the Flow card: only its host and why', async () => {
    const lines = vi.fn();
    const homey = fakeHomey(fakeApi());
    const address = 'http://admin:hunter2@127.0.0.1:1/private?key=topsecret';
    const popups = new PopupService(homey, { cameras: {} as any, web: { list: () => [] } as any }, lines, lines);
    const said: string[] = [];
    for (const url of [address, 'htp//admin:hunter2@cam.local/x?key=topsecret']) {
      said.push(await popups.show({ target: 'all', text: 'Door', seconds: 5, picture: { url } }).then(() => 'shown', (e: Error) => e.message));
    }
    expect(said[0]).toContain('(127.0.0.1:1: Could not connect');
    expect(said[1]).toMatch(/: …@cam\.local\/x\?…$/);
    const feeds = new JsonFeedService(homey, lines, lines, { secrets: Secrets.for(homey) });
    await feeds.sample(feeds.save({ name: 'W', url: address }).id);
    await new CalendarService(homey, lines, lines).feed(address).catch(() => {});
    await new FrameCheck(homey, lines, lines).check(address);
    const logged = JSON.stringify([lines.mock.calls.map(c => c.map(String)), said, feeds.describe()]);
    expect(lines).toHaveBeenCalledTimes(4);
    for (const secret of ['hunter2', 'topsecret', 'private']) expect(logged).not.toContain(secret);
  });
});

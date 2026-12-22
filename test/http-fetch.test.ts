import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chunksOf, discard, httpFetch, readCapped } from '../lib/httpFetch.js';

vi.unmock('../lib/httpFetch.js');

const servers: Server[] = [];
async function serve(answer: RequestListener) {
  const sockets = new Set<Socket>();
  const server = createServer(answer);
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  servers.push(server);
  await new Promise<void>(r => { server.listen(0, '127.0.0.1', r); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/private?key=topsecret`, sockets };
}
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });
const signal = (ms = 5000) => AbortSignal.timeout(ms);

describe('httpFetch', () => {
  it('answers the status, the headers and the text, compressed or not', async () => {
    const { url } = await serve((req, res) => {
      const how = req.headers['x-how'];
      res.setHeader('Last-Modified', 'yesterday');
      if (how === 'gzip') res.setHeader('Content-Encoding', 'gzip').end(gzipSync('Blåbær'));
      else if (how === 'br') res.setHeader('Content-Encoding', 'br').end(brotliCompressSync('Blåbær'));
      else res.writeHead(how === '304' ? 304 : 404).end(how === '304' ? undefined : 'Blåbær');
    });
    for (const how of ['gzip', 'br']) expect(await (await httpFetch(url, { headers: { 'X-How': how }, signal: signal() })).text()).toBe('Blåbær');
    const missing = await httpFetch(url, { signal: signal() });
    expect([missing.ok, missing.status, missing.headers.get('last-modified'), missing.headers.get('expires'), await missing.text()]).toEqual([false, 404, 'yesterday', null, 'Blåbær']);
    expect((await httpFetch(url, { headers: { 'X-How': '304' }, signal: signal() })).status).toBe(304);
  });

  it('stops at the limit and lets go of the connection, as when only the headers are wanted', async () => {
    const { url, sockets } = await serve((_req, res) => {
      const more = () => { while (!res.destroyed && res.write(Buffer.alloc(16384)));  };
      res.on('drain', more).on('error', () => {});
      more();
    });
    expect(await readCapped(await httpFetch(url, { signal: signal() }), 100_000)).toBeNull();
    await vi.waitFor(() => expect(sockets.size).toBe(0));
    discard(await httpFetch(url, { signal: signal() }));
    await vi.waitFor(() => expect(sockets.size).toBe(0));
  });

  it('reads an answer within the limit whole', async () => {
    const { url } = await serve((_req, res) => { res.end(Buffer.alloc(100_000, 7)); });
    const bytes = await readCapped(await httpFetch(url, { signal: signal() }), 100_000);
    expect([bytes?.length, bytes?.[99_999]]).toEqual([100_000, 7]);
  });

  it('gives up when the time is over: without an answer, halfway through one, and on one nobody reads', async () => {
    const silent = await serve(() => {});
    await expect(httpFetch(silent.url, { signal: signal(50) })).rejects.toMatchObject({ name: 'TimeoutError', message: 'Timed out' });
    await expect(httpFetch(silent.url, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'TimeoutError' });
    const half = await serve((_req, res) => { res.write('half'); });
    const res = await httpFetch(half.url, { signal: signal(100) });
    await expect(res.text()).rejects.toMatchObject({ name: 'TimeoutError', message: 'Timed out' });
    await httpFetch(half.url, { signal: signal(100) });
    await vi.waitFor(() => expect(half.sockets.size).toBe(0));
  });

  it("never says the address in an error, only the system's code", async () => {
    const said = async (p: Promise<unknown>) => p.then(() => 'fine', (e: any) => `${e.message} ${e.code} ${e.stack}`);
    const refused = await said(httpFetch('http://127.0.0.1:1/private?key=topsecret', { signal: signal() }));
    expect(refused).toMatch(/^Could not connect \(ECONNREFUSED\) ECONNREFUSED/);
    const cut = await serve((_req, res) => { res.writeHead(200, { 'content-length': '100' }).write('half'); setTimeout(() => res.destroy(), 20); });
    const broken = await said(httpFetch(cut.url, { signal: signal() }).then(r => r.text()));
    const chunks = await said(httpFetch(cut.url, { signal: signal() }).then(async (r) => { for await (const _ of chunksOf(r)) { /* until it breaks */ } }));
    const loop = await serve((_req, res) => { res.writeHead(302, { location: '/private?key=topsecret' }).end(); });
    const looped = await said(httpFetch(loop.url, { signal: signal() }));
    for (const text of [refused, broken, chunks, looped]) {
      expect(text).not.toMatch(/^fine/);
      expect(text).not.toContain('topsecret');
    }
  });
});

describe("Node's own fetch", () => {
  const root = fileURLToPath(new URL('../', import.meta.url));

  it('is used by none of the app, nor what loads it', () => {
    const files = ['app.ts', 'api.ts', ...readdirSync(`${root}lib`).filter(f => f.endsWith('.ts')).map(f => `lib/${f}`),
      ...readdirSync(`${root}widgets`).map(w => `widgets/${w}/api.ts`)];
    const uses = files.filter((f) => {
      let text: string;
      try { text = readFileSync(root + f, 'utf8'); } catch { return false; } // a widget without an api.ts
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      return /(?<![\w.'])(fetch\((?!\))|new (Headers|Response|Request|FormData|WebSocket)\b)|from '(node:)?http'/.test(code);
    });
    expect(uses).toEqual([]);
  });

  // A process of its own, as vitest itself has loaded it. If homey-api's socket client stops looking for a global
  // WebSocket, the line in lib/homeyApi.ts can go; if something else of its loads undici, this fails.
  it("isn't loaded by homey-api while there's no global WebSocket", () => {
    const loaded = (hide: boolean) => execFileSync(process.execPath, ['-e', `
      ${hide ? "Reflect.deleteProperty(globalThis, 'WebSocket');" : ''}
      require('homey-api/lib/HomeyAPI/HomeyAPIV3Local.js');
      require('node-fetch');
      console.log(process.moduleLoadList.some(m => m.endsWith('internal/deps/undici/undici')));
    `], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } }).trim();
    expect(loaded(true)).toBe('false');
    expect(loaded(false)).toBe('true');
    expect(readFileSync(`${root}lib/homeyApi.ts`, 'utf8')).toContain("Reflect.deleteProperty(globalThis, 'WebSocket')");
  });
});

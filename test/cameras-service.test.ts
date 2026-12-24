import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, fakeDevice, fakeHomey, homeyApiMock } from './helpers/fakeHomey.js';
import { DEVICE_NAMES_SETTING } from '../lib/deviceNames.js';
import CameraService, { cameraImage, cameraVideos, h265Videos, hasCameraMedia, snapshotFiles } from '../lib/CameraService.js';

vi.mock('homey-api', () => homeyApiMock);

// As the Reolink app reports them (verified on the real Homey, 2026-10-04).
const image = (id: string, type = 'camera') => ({
  type, id: 'snapshot', title: 'Snapshot',
  imageObj: { id, ownerUri: 'homey:app:com.reolink', url: `/api/image/${id}`, lastUpdated: 1790672723645 },
});
const video = (id: string, videoId: string, codec = 'h264', title = `Camera (${id} - ${codec})`) => ({
  type: 'camera', id, title,
  videoObj: { id: videoId, ownerUri: 'homey:app:com.reolink', type: 'rtsp', options: {} },
});
const camera = (id: string, name: string, extra: object) => Object.assign(fakeDevice({ id, name, caps: {} }), extra);

const kitchen = () => camera('kitchen', 'E1 Kitchen', { images: [image('img-k')], videos: [video('main', 'vid-km', 'h265'), video('sub', 'vid-ks')] });
const terrace = () => camera('terrace', 'C4 Terrace', { images: [], videos: [] });

function setup(devices = [kitchen(), terrace()]) {
  const api = Object.assign(fakeApi({ devices }), {
    baseUrl: 'http://homey',
    videos: {
      videoOffer: vi.fn(async ({ id }: { id: string }) => ({ answerSdp: `answer for ${id}`, streamId: `video_${id}` })),
      videoKeepAlive: vi.fn(async () => undefined),
    },
  });
  const homey = fakeHomey(api);
  return { api, homey, service: new CameraService(homey, () => {}) };
}

function stubFetch(type = 'image/jpeg') {
  const fetch = vi.fn(async (_url: string) => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': type } }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('state', () => {
  it('keeps a camera whose read fails because Homey is busy, and drops a deleted one', async () => {
    const { api, service } = setup();
    const [first] = await service.getState(['kitchen']);
    expect('missing' in first).toBe(false);
    api.devices.getDevice.mockRejectedValueOnce(Object.assign(new Error('Too many requests.'), { statusCode: 429 }));
    expect(await service.getState(['kitchen'])).toEqual([first]);
    api.devices.getDevice.mockRejectedValueOnce(new Error('Not Found'));
    expect(await service.getState(['kitchen'])).toEqual([{ id: 'kitchen', missing: true }]);
    // Its image goes too, so a snapshot isn't fetched from a deleted camera.
    expect((service as any).imageUrls.has('kitchen')).toBe(false);
  });
});

describe('cameraImage / cameraVideos', () => {
  it('picks the camera image, else any image', () => {
    expect(cameraImage({ images: [image('art', 'media'), image('snap')] })).toEqual({ id: 'snap', url: '/api/image/snap', lastUpdated: 1790672723645 });
    expect(cameraImage({ images: [image('art', 'media')] })?.id).toBe('art');
    expect(cameraImage({ images: [] })).toBeNull();
    expect(cameraImage({})).toBeNull();
  });

  it('prefers the sub stream, then one that isn\'t H.265', () => {
    expect(cameraVideos({ videos: [video('main', 'm'), video('sub', 's')] })[0]).toBe('s');
    expect(cameraVideos({ videos: [video('main', 'm', 'h265'), video('other', 'o')] })[0]).toBe('o');
    expect(cameraVideos({ videos: [video('main', 'm', 'h265')] })[0]).toBe('m');
    expect(cameraVideos({ videos: [] })).toEqual([]);
  });

  it('lists every stream, best first, so live view can fall back', () => {
    expect(cameraVideos({ videos: [video('main', 'm', 'h265'), video('sub', 's')] })).toEqual(['s', 'm']);
    // A stream that says H.264 before one that says nothing, H.265 last; otherwise the app's order.
    expect(cameraVideos({ videos: [
      video('a', 'a', 'h265'), video('b', 'b', '', 'Lens 2'), video('c', 'c', 'h264'), video('d', 'd', '', 'Lens 1'),
    ] })).toEqual(['c', 'b', 'd', 'a']);
    // A single stream (a camera on a Reolink Home Hub or NVR) is still tried.
    expect(cameraVideos({ videos: [video('main', 'm', 'h265')] })).toEqual(['m']);
    expect(cameraVideos({ videos: [{ id: 'x', title: 'No object' }] })).toEqual([]);
    expect(cameraVideos({})).toEqual([]);
  });

  it('tells a camera that calls itself a sensor (Synology) by its picture or stream', () => {
    expect(hasCameraMedia({ class: 'sensor', images: [image('snap')] })).toBe(true);
    expect(hasCameraMedia({ class: 'sensor', images: [], videos: [video('main', 'm')] })).toBe(true);
    expect(hasCameraMedia({ class: 'sensor', images: [image('art', 'media')] })).toBe(false);
    expect(hasCameraMedia({ class: 'sensor', capabilities: ['alarm_motion'] })).toBe(false);
  });

  it('names the H.265 streams', () => {
    expect(h265Videos({ videos: [video('main', 'm', 'h265'), video('sub', 's'), video('x', 'x', 'HEVC')] })).toEqual(['m', 'x']);
    expect(h265Videos({})).toEqual([]);
  });
});

describe('listCameras', () => {
  it('lists cameras, doorbells and any device with a camera picture or stream (Synology: class sensor), None first', async () => {
    const synology = camera('syn', 'Garden', { class: 'sensor', images: [image('img-s')] });
    const doorbell = camera('bell', 'Doorbird', { class: 'doorbell', images: [] });
    const motion = Object.assign(fakeDevice({ id: 'pir', name: 'Hall motion', class: 'sensor', caps: {} }), { images: [] });
    const art = camera('sonos', 'Sonos', { class: 'speaker', images: [image('img-a', 'media')] });
    const { service } = setup([Object.assign(kitchen(), { class: 'camera' }), synology, doorbell, motion, art]);
    expect((await service.listCameras('')).map(i => i.id)).toEqual(['none', 'bell', 'kitchen', 'syn']);
    expect((await service.listCameras('gard')).map(i => i.id)).toEqual(['syn']);
  });
});

describe('getState', () => {
  it('shows the name as the device names setting says', async () => {
    const { homey, service } = setup([camera('kitchen', 'E1 Kitchen | Hall', { images: [], videos: [] })]);
    homey.settings.set(DEVICE_NAMES_SETTING, { mode: 'before', separator: '|' });
    expect(await service.getState(['kitchen'])).toMatchObject([{ id: 'kitchen', name: 'E1 Kitchen' }]);
  });

  it('returns the cameras in the order asked, with missing ones marked', async () => {
    const { service } = setup();
    expect(await service.getState(['terrace', 'nope', 'kitchen'])).toEqual([
      { id: 'terrace', name: 'C4 Terrace', icon: null, image: null, video: null, videos: [], h265: [], battery: null },
      { id: 'nope', missing: true },
      { id: 'kitchen', name: 'E1 Kitchen', icon: null, image: { id: 'img-k', url: '/api/image/img-k', lastUpdated: 1790672723645 }, video: 'vid-ks', videos: ['vid-ks', 'vid-km'], h265: ['vid-km'], battery: null },
    ]);
  });
});

describe('battery', () => {
  const withCaps = (id: string, caps: Record<string, object>) => Object.assign(fakeDevice({ id, name: id, caps }), { images: [image(`img-${id}`)], videos: [] });

  it('sends the level and the low alarm for the badge, sub-capabilities too, and null without either', async () => {
    const { service } = setup([
      withCaps('level', { measure_battery: { value: 14 } }),
      withCaps('alarm', { 'alarm_battery.cam': { value: true } }),
      withCaps('both', { measure_battery: { value: 80 }, alarm_battery: { value: false } }),
      withCaps('unread', { measure_battery: { value: null } }),
      withCaps('mains', { alarm_motion: { value: false } }),
    ]);
    const state = await service.getState(['level', 'alarm', 'both', 'unread', 'mains']);
    expect(state.map(d => ('battery' in d ? d.battery : 'missing'))).toEqual([
      { level: 14, low: null },
      { level: null, low: true },
      { level: 80, low: false },
      { level: null, low: null },
      null,
    ]);
  });
});

describe('idle cameras', () => {
  it('forgets a camera no request has asked for in 10 minutes', async () => {
    const { service } = setup();
    await service.getState(['kitchen']);
    expect((service as any).last.has('kitchen')).toBe(true);
    expect((service as any).imageUrls.has('kitchen')).toBe(true);
    vi.advanceTimersByTime(11 * 60e3);
    await service.getState(['terrace']);
    expect((service as any).last.has('kitchen')).toBe(false);
    expect((service as any).imageUrls.has('kitchen')).toBe(false);
    expect((service as any).last.has('terrace')).toBe(true);
  });
});

describe('getSnapshot', () => {
  it('fetches the image from Homey as base64', async () => {
    const fetch = stubFetch();
    const { service } = setup();
    expect(await service.getSnapshot('kitchen')).toEqual({ type: 'image/jpeg', data: 'AQID' });
    expect(fetch).toHaveBeenCalledWith('http://homey/api/image/img-k', { signal: expect.any(AbortSignal) });
  });

  it('shares one fetch within 2 s, then fetches again', async () => {
    const fetch = stubFetch();
    const { service } = setup();
    await Promise.all([service.getSnapshot('kitchen'), service.getSnapshot('kitchen')]);
    await service.getSnapshot('kitchen');
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2100);
    await service.getSnapshot('kitchen');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fails for a camera without an image, or a response that isn\'t one', async () => {
    stubFetch('application/json');
    const { service } = setup();
    await expect(service.getSnapshot('terrace')).rejects.toThrow('No camera image');
    await expect(service.getSnapshot('kitchen')).rejects.toThrow('Snapshot is application/json');
  });
});

describe('getSnapshot, when the picture\'s address has changed since', () => {
  /** The kitchen's picture known at `img-k`, which is gone; the camera says `now`. */
  async function moved(now: string) {
    const known = setup();
    await known.service.getState(['kitchen']);
    const fetch = vi.fn(async (url: string) => (url.endsWith('/img-k')
      ? new Response('Not Found', { status: 404 }) : new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })));
    vi.stubGlobal('fetch', fetch);
    known.api.devices.getDevice.mockResolvedValue(Object.assign(kitchen(), { images: [image(now)] }) as any);
    return { ...known, fetch };
  }

  it('reads the camera again and fetches the new one, for a popup or a kept picture too', async () => {
    const { service, fetch } = await moved('img-new');
    expect(await service.getSnapshot('kitchen')).toEqual({ type: 'image/jpeg', data: 'AQID' });
    await vi.advanceTimersByTimeAsync(2100);
    await service.getSnapshot('kitchen');
    expect(fetch.mock.calls.map(c => c[0].split('/').pop())).toEqual(['img-k', 'img-new', 'img-new']);
  });

  it('asks a camera whose address is the same only once: every try wakes a battery camera', async () => {
    const { service, fetch } = await moved('img-k');
    await expect(service.getSnapshot('kitchen')).rejects.toThrow('404');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('getWidgetSnapshot', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('refuses pictures past the allowance, before asking the camera, and gives them again as it refills', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    // 1.5 MB of base64 a picture: the allowance of 8 MB is used up by the sixth.
    const fetch = vi.fn(async (_url: string) => new Response(new Uint8Array(1_125_000), { headers: { 'content-type': 'image/jpeg' } }));
    vi.stubGlobal('fetch', fetch);
    const log = vi.fn();
    const { api, homey } = setup();
    const service = new CameraService(homey, log);
    // Six at once share one fetch (2 s), but each is sent, so each counts.
    for (let i = 0; i < 6; i++) expect(await service.getWidgetSnapshot('kitchen')).toMatchObject({ type: 'image/jpeg' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await service.getWidgetSnapshot('kitchen')).toEqual({ limited: true });
    expect(await service.getWidgetSnapshot('kitchen')).toEqual({ limited: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1); // said once, not per refusal
    expect(log.mock.calls[0][0]).toContain('1 snapshot through the app refused');
    // 0.3 MB a second: five seconds on, the next one comes.
    await vi.advanceTimersByTimeAsync(5000);
    expect(await service.getWidgetSnapshot('kitchen')).toMatchObject({ type: 'image/jpeg' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(api.devices.getDevice).toHaveBeenCalledTimes(1);
  });

  it('does not count the popups\' pictures', async () => {
    const fetch = vi.fn(async (_url: string) => new Response(new Uint8Array(4_500_000), { headers: { 'content-type': 'image/jpeg' } }));
    vi.stubGlobal('fetch', fetch);
    const { service } = setup();
    for (let i = 0; i < 2; i++) await service.getSnapshot('kitchen'); // 12 MB of base64, past the allowance
    expect(await service.getWidgetSnapshot('kitchen')).toMatchObject({ type: 'image/jpeg' });
  });
});

describe('live view', () => {
  it('passes the offer to Homey and returns its answer and stream id', async () => {
    const { service, api } = setup();
    expect(await service.offer('vid-ks', 'v=0 offer')).toEqual({ answer: 'answer for vid-ks', streamId: 'video_vid-ks' });
    expect(api.videos.videoOffer).toHaveBeenCalledWith({ id: 'vid-ks', offer: 'v=0 offer' });
    await service.keepAlive('vid-ks', 'video_vid-ks');
    expect(api.videos.videoKeepAlive).toHaveBeenCalledWith({ id: 'vid-ks', streamId: 'video_vid-ks' });
  });

  it('tells the widget and a popup which streams the camera\'s own app answers, and nothing new for the others', async () => {
    const ring = camera('ring', 'Front', {
      videos: [
        { type: 'camera', id: 'main', title: 'Live', videoObj: { id: 'vid-r', type: 'webrtc', options: { dataChannel: true } } },
        { type: 'camera', id: 'alt', title: 'Live', videoObj: { id: 'vid-a', type: 'webrtc', options: { dataChannel: false } } },
        { type: 'camera', id: 'bare', title: 'Live', videoObj: { id: 'vid-b', type: 'webrtc', options: {} } }, // the SDK's default is true
        video('sub', 'vid-s'),
      ],
    });
    const { service } = setup([ring, kitchen()]);
    const [r, k] = await service.getState(['ring', 'kitchen']) as any[];
    expect(r).toMatchObject({ videos: ['vid-s', 'vid-r', 'vid-a', 'vid-b'], webrtc: { 'vid-r': { dataChannel: true }, 'vid-a': { dataChannel: false }, 'vid-b': { dataChannel: true } } });
    expect(k).not.toHaveProperty('webrtc');
    expect((await service.getVideos('ring')).videos).toEqual(['vid-s', { id: 'vid-r', dataChannel: true }, { id: 'vid-a', dataChannel: false }, { id: 'vid-b', dataChannel: true }]);
    expect((await service.getVideos('kitchen')).videos).toEqual(['vid-ks', 'vid-km']);
  });

  it('logs what a refused offer held by name only, and never a stream\'s address', async () => {
    const { api, homey } = setup();
    const log = vi.fn();
    const service = new CameraService(homey, log);
    const sdp = 'v=0\r\nc=IN IP4 192.168.1.50\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
    api.videos.videoOffer.mockRejectedValue(new Error('400 Bad Request'));
    await expect(service.offer('vid-r', sdp)).rejects.toThrow('400 Bad Request');
    expect(log.mock.calls).toEqual([['Camera video vid-r: refused an offer of audio, video, application']]);
    expect(api.videos.videoOffer).toHaveBeenLastCalledWith({ id: 'vid-r', offer: sdp, $timeout: 30e3 }); // a battery camera wakes up first
    api.videos.videoOffer.mockRejectedValue(new Error('streams: rtsp://admin:camera-secret@192.168.1.50:554/main: timeout'));
    await expect(service.offer('vid-ks', 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n')).rejects.toThrow(/^streams: \(address\) timeout$/);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('fails without an answer', async () => {
    const { service, api } = setup();
    api.videos.videoOffer.mockResolvedValueOnce({} as any);
    await expect(service.offer('vid-ks', 'v=0')).rejects.toThrow('No answer from Homey');
  });
});

describe('kept snapshots (the long refresh)', () => {
  const HOUR = 3600e3;
  function keeping(devices?: any[]) {
    const stored = new Map<string, string>();
    const prune = vi.fn();
    const files = { read: (id: string) => stored.get(id) ?? null, write: (id: string, t: string) => { stored.set(id, t); }, prune };
    const { homey } = setup(devices);
    return { stored, prune, homey, service: new CameraService(homey, () => {}, () => {}, files) };
  }

  it('asks the camera once, then gives the kept picture until it is older than maxAge', async () => {
    const fetch = stubFetch();
    const { service, prune } = keeping();
    await service.getState(['kitchen']);
    const first = await service.getKeptSnapshot('kitchen', HOUR);
    expect(first).toEqual({ type: 'image/jpeg', data: 'AQID', at: Date.now() });
    expect(prune).toHaveBeenCalled();
    vi.advanceTimersByTime(HOUR - 1000);
    expect(await service.getKeptSnapshot('kitchen', HOUR)).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(((await service.getKeptSnapshot('kitchen', HOUR)) as any).at).toBe(Date.now());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('survives a restart of the app', async () => {
    const fetch = stubFetch();
    const { service, stored, prune } = keeping();
    await service.getState(['kitchen']);
    const first = await service.getKeptSnapshot('kitchen', HOUR);
    const files = { read: (id: string) => stored.get(id) ?? null, write: () => {}, prune };
    expect(await new CameraService(setup().homey, () => {}, () => {}, files).getKeptSnapshot('kitchen', HOUR)).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not send the picture the widget already shows', async () => {
    const fetch = stubFetch();
    const { service } = keeping();
    await service.getState(['kitchen']);
    const first: any = await service.getKeptSnapshot('kitchen', HOUR);
    expect(await service.getKeptSnapshot('kitchen', HOUR, first.at)).toEqual({ same: true });
    expect(await service.getKeptSnapshot('kitchen', HOUR, first.at - 1)).toEqual(first);
    expect(await service.getKeptSnapshot('kitchen', Infinity, first.at)).toEqual({ same: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a Flow takes a new picture however young the last one, and tells the widgets', async () => {
    const fetch = stubFetch();
    const { service, homey } = keeping();
    await service.refreshPicture('kitchen');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(homey.api.realtime).toHaveBeenLastCalledWith('cameras:picture', { deviceId: 'kitchen' });
    vi.advanceTimersByTime(5000);
    await service.refreshPicture('kitchen');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(((await service.getKeptSnapshot('kitchen', Infinity)) as any).at).toBe(Date.now());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a Flow is told when the camera fails, past the retry pause, and the old picture stays', async () => {
    const fetch = stubFetch();
    const { service, homey, stored } = keeping();
    await service.refreshPicture('kitchen');
    const kept = stored.get('kitchen');
    fetch.mockRejectedValue(new Error('asleep'));
    vi.advanceTimersByTime(5000);
    await expect(service.refreshPicture('kitchen')).rejects.toThrow();
    vi.advanceTimersByTime(5000);
    await expect(service.refreshPicture('kitchen')).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(homey.api.realtime).toHaveBeenCalledTimes(1);
    expect(stored.get('kitchen')).toBe(kept);
  });

  it('a Flow marks a video-only camera\'s frame as wanted, until a new one is kept', async () => {
    const { service, homey } = keeping([camera('terrace', 'C4 Terrace', { images: [], videos: [video('main', 'vid-t')] })]);
    await service.getState(['terrace']);
    service.keepFrame('terrace', 'image/jpeg', 'AQID');
    const at = Date.now();
    expect(service.getKeptFrame('terrace', at)).toEqual({ same: true });
    await service.refreshPicture('terrace');
    expect(homey.api.realtime).toHaveBeenLastCalledWith('cameras:picture', { deviceId: 'terrace', grab: true });
    expect(service.getKeptFrame('terrace', at)).toEqual({ type: 'image/jpeg', data: 'AQID', at, wanted: true });
    vi.advanceTimersByTime(1000);
    service.keepFrame('terrace', 'image/jpeg', 'BBBB');
    expect(service.getKeptFrame('terrace')).toEqual({ type: 'image/jpeg', data: 'BBBB', at: at + 1000 });
  });

  it('a Flow fails for a device with neither a picture nor a video', async () => {
    const { service, homey } = keeping();
    await expect(service.refreshPicture('terrace')).rejects.toThrow('No camera image');
    expect(homey.api.realtime).not.toHaveBeenCalled();
  });

  it('the Flow card lists cameras without None', async () => {
    const { service } = keeping();
    const items = await service.listFlowCameras('');
    expect(items.length).toBeGreaterThan(0);
    expect(items.some(i => i.id === 'none')).toBe(false);
  });

  it('wakes a camera once for two screens at the same time', async () => {
    const fetch = stubFetch();
    const { service } = keeping();
    await service.getState(['kitchen']);
    await Promise.all([service.getKeptSnapshot('kitchen', HOUR), service.getKeptSnapshot('kitchen', HOUR)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives the kept picture when the camera fails, and leaves the camera alone for 5 min', async () => {
    const fetch = stubFetch();
    const { service } = keeping();
    await service.getState(['kitchen']);
    const first = await service.getKeptSnapshot('kitchen', HOUR);
    vi.advanceTimersByTime(HOUR + 3000);
    fetch.mockRejectedValue(new Error('asleep'));
    expect(await service.getKeptSnapshot('kitchen', HOUR)).toEqual(first);
    expect(await service.getKeptSnapshot('kitchen', HOUR)).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5 * 60e3);
    await service.getKeptSnapshot('kitchen', HOUR);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('asks the camera when the file is broken', async () => {
    const fetch = stubFetch();
    const { service, stored } = keeping();
    await service.getState(['kitchen']);
    stored.set('kitchen', '{broken');
    expect(((await service.getKeptSnapshot('kitchen', HOUR)) as any).data).toBe('AQID');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps a grabbed frame only for a camera a state named, and only a JPEG of a sensible size', async () => {
    const { service } = keeping();
    expect(() => service.keepFrame('kitchen', 'image/jpeg', 'AQID')).toThrow('Invalid frame');
    expect(service.getKeptFrame('kitchen')).toEqual({ none: true });
    await service.getState(['kitchen']);
    expect(() => service.keepFrame('kitchen', 'text/html', 'AQID')).toThrow('Invalid frame');
    expect(() => service.keepFrame('kitchen', 'image/jpeg', 'A'.repeat(1024 * 1024 + 1))).toThrow('Invalid frame');
    service.keepFrame('kitchen', 'image/jpeg', 'AQID');
    expect(service.getKeptFrame('kitchen')).toEqual({ type: 'image/jpeg', data: 'AQID', at: Date.now() });
  });
});

describe('snapshotFiles', () => {
  it('names files by a hash, and prunes only its own old ones', () => {
    vi.useRealTimers();
    const dir = mkdtempSync(join(tmpdir(), 'wk-cameras-'));
    try {
      const files = snapshotFiles(dir);
      files.write('../../evil', 'x');
      expect(files.read('../../evil')).toBe('x');
      const [name] = readdirSync(dir);
      expect(name).toMatch(/^camera-snapshot-[0-9a-f]{32}\.json$/);
      writeFileSync(join(dir, 'secrets.json'), '{}');
      files.prune(60e3);
      expect(readdirSync(dir)).toHaveLength(2);
      const old = new Date(Date.now() - 120e3);
      utimesSync(join(dir, name), old, old);
      utimesSync(join(dir, 'secrets.json'), old, old);
      files.prune(60e3);
      expect(readdirSync(dir)).toEqual(['secrets.json']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

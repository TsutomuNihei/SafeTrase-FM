import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localServer } from '../server/local.mjs';
import { MemoryStore, UpstashStore, MAX_AUDIO, TTL } from '../server/state.mjs';
import { makeHandler } from '../server/relay.mjs';
import { hostedHandler } from '../api/handler.mjs';

const wav = 'data:audio/wav;base64,UklGRg==';
const postBody = obj => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj) });
async function fixture(t, options = {}, handler) {
  const server = handler ? createServer(handler) : localServer({ groqKey: '', ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  async function api(op, args = {}, expected = 200) {
    const r = await fetch(`${base}/api/fm`, postBody({ op, ...args }));
    const data = await r.json();
    assert.equal(r.status, expected, JSON.stringify(data).slice(0, 400));
    assert.equal(r.headers.get('cache-control'), 'no-store');
    if (expected >= 400) assert.deepEqual(Object.keys(data), ['error']);
    return data;
  }
  return { api, base };
}
const clip = (token, day, caption = 'Hello 💛', dataUrl = wav) => ({ token, day, caption, dataUrl });

async function exercisePair(api) {
  const { patientToken: p, familyToken: f } = await api('create');
  const { patientToken: p2, familyToken: f2 } = await api('create');
  assert.notEqual(p, f);
  assert.notEqual(p, p2);
  for (const token of [p, f, p2, f2]) assert.ok(token.length >= 64);
  assert.deepEqual(await api('status', { token: f }), { receipt: null, clips: [] });
  const day = '2024-02-29';
  const { id } = await api('putClip', clip(f, day));
  assert.deepEqual(await api('clip', { token: p, id }), { day, caption: 'Hello 💛', id, dataUrl: wav });
  assert.deepEqual(await api('status', { token: f }), { receipt: null, clips: [{ day, caption: 'Hello 💛', id }] });
  await api('clip', { token: p2, id }, 404);
  await api('receipt', { token: f, day }, 403);
  await api('putClip', clip(p, day), 403);
  await api('revoke', { token: f }, 403);
  const replacement = await api('putClip', clip(f, day, 'Replacement'));
  assert.notEqual(id, replacement.id);
  await api('clip', { token: f, id }, 404);
  assert.equal((await api('clip', { token: f, id: replacement.id })).caption, 'Replacement');
  await Promise.all(['2024-03-03', '2024-03-01'].map(day => api('receipt', { day, token: p })));
  assert.deepEqual((await api('status', { token: f })).receipt, { day: '2024-03-03' });
  assert.deepEqual(await api('status', { token: f2 }), { receipt: null, clips: [] });
  await api('revoke', { token: p });
  await api('status', { token: f }, 401);
  await api('receipt', { token: p, day }, 401);
  await api('putClip', clip(f, day), 401);
}

test('HTTP relay isolates sessions, enforces roles, returns metadata only, revokes both roles', async t => {
  const { api } = await fixture(t);
  assert.deepEqual(await api('capabilities'), { pairing: true, transcription: false });
  await exercisePair(api);
});

// Exercise the exact same HTTP contract with a local store and two independent
// Redis-backed handlers. The only time input is the relay's injected clock.
async function exerciseCallback(api, at) {
  at('2011-12-29T22:00:00Z'); // Noon on Dec 29 in Apia. Dec 30 never existed.
  const first = await api('create');
  const noReceipt = { receipt: null, clips: [] };
  await api('setCallback', { token: first.patientToken, rule: { days: 2, phone: '' }, zone: 'Pacific/Apia' });
  at('2011-12-30T10:00:00Z'); // Midnight on Dec 31: only Dec 29 completed.
  assert.deepEqual(await api('status', { token: first.familyToken }), noReceipt);
  at('2011-12-31T10:00:00Z'); // Jan 1: Dec 29 and Dec 31 completed.
  assert.deepEqual(await api('status', { token: first.familyToken }), { ...noReceipt, callback: { phone: '' } });
  await api('revoke', { token: first.patientToken });

  at('2026-03-05T05:00:00Z');
  const { patientToken: p, familyToken: f } = await api('create');
  const get = () => api('getCallback', { token: p });
  const status = () => api('status', { token: f });
  const set = (days, phone, zone = 'America/New_York') =>
    api('setCallback', { token: p, rule: { days, phone }, zone });
  assert.deepEqual(await get(), { rule: null }); // Legacy session, fields absent.
  assert.deepEqual(await status(), noReceipt);
  await api('getCallback', { token: f }, 403);
  await api('setCallback', { token: f, rule: null }, 403);
  await api('getCallback', { token: f.replace(/^f/, 'p') }, 401);
  const initial = { receipt: { day: '2026-03-05' }, clips: [] };
  await api('receipt', { token: p, day: initial.receipt.day });

  at('2026-03-08T04:55:00Z'); // Mar 7, 23:55 in New York; spring-forward night.
  assert.deepEqual(await set(2, '+1 (415) 555-0123'), { ok: true });
  assert.deepEqual(await get(), { rule: { days: 2, phone: '+14155550123' } });
  assert.deepEqual(await status(), initial); // No retroactive pre-opt-in misses.
  at('2026-03-09T03:59:59.999Z');
  assert.deepEqual(await status(), initial);
  at('2026-03-09T04:00:00Z'); // Mar 9 despite only 23h05m since opt-in.
  assert.deepEqual(await status(), { ...initial, callback: { phone: '+14155550123' } });
  await set(2, '(02) 9111 2233');
  assert.deepEqual(await status(), { ...initial, callback: { phone: '0291112233' } });
  await set(3, '02 9111 2233'); // Threshold edits keep the original baseline.
  assert.deepEqual(await status(), initial);
  at('2026-03-10T04:00:00Z');
  assert.deepEqual(await status(), { ...initial, callback: { phone: '0291112233' } });
  await Promise.all([set(2, ''), api('receipt', { token: p, day: '2026-03-10' })]);
  // Independent concurrent fields survive, and an older retry doesn't cancel
  // the latest shared day. Status never includes days, zone, or an opt-in flag.
  await api('receipt', { token: p, day: '2026-03-08' });
  const updated = { receipt: { day: '2026-03-10' }, clips: [] };
  assert.deepEqual(await status(), updated);
  assert.deepEqual(await get(), { rule: { days: 2, phone: '' } });
  at('2026-03-12T04:00:00Z');
  assert.deepEqual(await status(), updated); // Only Mar 11 missed.
  at('2026-03-13T04:00:00Z');
  assert.deepEqual(await status(), { ...updated, callback: { phone: '' } });
  for (let i = 0; i < 2; i++) assert.deepEqual(await api('setCallback', { token: p, rule: null }), { ok: true });
  assert.deepEqual(await get(), { rule: null });
  at('2026-03-15T04:00:00Z');
  assert.deepEqual(await status(), updated);
  await set(1, undefined, 'UTC'); // Blank number: prompt without a dial target.
  assert.deepEqual(await status(), updated); // Fresh opt-in, not the old baseline.
  at('2026-03-16T00:00:00Z');
  assert.deepEqual(await status(), { ...updated, callback: { phone: '' } });
  await api('revoke', { token: p });
  await api('status', { token: f }, 401);
  await api('getCallback', { token: p }, 401);

  at('2026-11-01T04:30:00Z'); // NY Nov 1, 00:30, just before a 25-hour day.
  const third = await api('create');
  const editZone = zone => api('setCallback', { token: third.patientToken, rule: { days: 1 }, zone });
  const read = () => api('status', { token: third.familyToken });
  await editZone('America/New_York');
  at('2026-11-01T18:15:00Z'); // Already Nov 2 in Kathmandu; changing zone is not a new opt-in.
  await editZone('Asia/Kathmandu');
  assert.deepEqual(await read(), { ...noReceipt, callback: { phone: '' } });
  await editZone('America/New_York');
  at('2026-11-02T04:59:59.999Z'); // Over 24 hours since opting in, but Nov 1 is not over.
  assert.deepEqual(await read(), noReceipt);
  at('2026-11-02T05:00:00Z');
  assert.deepEqual(await read(), { ...noReceipt, callback: { phone: '' } });
  await api('revoke', { token: third.patientToken });
}

test('callback disclosure follows actual completed local days, opt-in and shared receipts', async t => {
  let now;
  const clock = () => now;
  const { api } = await fixture(t, { store: new MemoryStore({ clock }) });
  await exerciseCallback(api, iso => { now = Date.parse(iso); });
});

test('callback schema rejects short codes, unsafe numbers, private fields, clock overrides and invalid zones', async t => {
  const { api } = await fixture(t);
  const { patientToken: p, familyToken: f } = await api('create');
  const write = (rule, zone, status = 400, extra = {}) => api('setCallback', { token: p, rule, zone, ...extra }, status);
  for (const days of [0, 15, -1, 1.5, '2', null, undefined]) await write({ days, phone: '' }, 'UTC');
  for (const phone of ['000', '911', '112', '9-9-9', '13 11 14', '+000012345678', '1'.repeat(16),
    61412345678, null, 'tel:+61412345678', '5551234;123', '*1234567#', '1234567\n911', '++4412345678']) {
    await write({ days: 1, phone }, 'UTC');
  }
  for (const zone of [null, undefined, '', '+05:30', 'Unknown/City', 1]) await write({ days: 1 }, zone);
  for (const rule of [undefined, 'no', [], true, { days: 1, note: 'medical detail' }]) await write(rule, 'UTC');
  await write({ days: 2 }, 'UTC', 400, { enabledAt: 0 });
  await write(null, 'not a zone');
  await api('status', { token: f, now: 1 }, 400);
  await api('receipt', { token: p, day: '2026-01-03', privateEntry: 'not accepted' }, 400);
  assert.deepEqual(await api('getCallback', { token: p }), { rule: null });
  await write({ days: 14, phone: '0044 20 7946 0958' }, 'Asia/Kathmandu', 200);
  assert.deepEqual(await api('getCallback', { token: p }), { rule: { days: 14, phone: '+442079460958' } });
  assert.deepEqual(await api('status', { token: f }), { receipt: null, clips: [] });
  assert.doesNotMatch((await api('getCallback', { token: f }, 403)).error, /7946|Kathmandu|14/);
});

test('unpaired hosted mode stays truthful even if a transcription key exists', async t => {
  const { api } = await fixture(t, {}, hostedHandler({ GROQ_API_KEY: 'test', UPSTASH_REDIS_REST_TOKEN: 'partial' }));
  assert.deepEqual(await api('capabilities'), { pairing: false, transcription: false });
  await api('create', {}, 503);
});

test('hosted errors never leak keys, raw capabilities or an in-memory pairing', async t => {
  const config = { UPSTASH_REDIS_REST_URL: 'https://test.invalid', UPSTASH_REDIS_REST_TOKEN: 'demo-secret' };
  let authorization;
  const { api } = await fixture(t, {}, hostedHandler(config, async (_url, init) => {
    authorization = init.headers.authorization;
    throw new Error('demo-secret');
  }));
  assert.equal((await api('capabilities')).pairing, true);
  assert.doesNotMatch((await api('create', {}, 503)).error, /demo-secret/);
  assert.equal(authorization, 'Bearer demo-secret');
});

test('hosted handler accepts platform-parsed JSON without re-reading the stream', async t => {
  const hosted = hostedHandler({});
  const { base } = await fixture(t, {}, (req, res) => {
    req.body = { op: 'capabilities' };
    return hosted(req, res);
  });
  const r = await fetch(`${base}/api/fm`, { method: 'POST', headers: { 'content-type': 'application/json' } });
  assert.deepEqual(await r.json(), { pairing: false, transcription: false });
});

test('concurrent clip and receipt writes preserve independent updates at the 31-date boundary', async t => {
  const { api } = await fixture(t);
  const { familyToken: f, patientToken: p } = await api('create');
  const puts = Array.from({ length: 31 }, (_, i) => api('putClip', clip(f, `2026-01-${String(i + 1).padStart(2, '0')}`)));
  await Promise.all([...puts, api('receipt', { token: p, day: '2026-01-19' })]);
  await api('putClip', clip(f, '2026-02-01'), 409);
  const replacements = await Promise.all(['A', 'B', 'C'].map(text => api('putClip', clip(f, '2026-01-01', text))));
  const result = await api('status', { token: p });
  assert.equal(result.clips.length, 31);
  assert.deepEqual(result.receipt, { day: '2026-01-19' });
  const current = result.clips.find(c => c.day === '2026-01-01');
  assert.ok(replacements.some(r => r.id === current.id));
  assert.equal((await api('clip', { token: f, id: current.id })).caption, current.caption);
});

test('validation enforces dates, captions, audio type, actual binary length, and request boundaries', async t => {
  const { api, base } = await fixture(t);
  const { patientToken: p, familyToken: f } = await api('create');
  for (const day of ['2025-02-29', '2026-13-01', '2026-1-01', '0000-01-01', null]) {
    await api('receipt', { token: p, day }, 400);
  }
  await api('status', { token: 'bad' }, 401);
  await api('putClip', clip(f, '2026-01-01', 'x'.repeat(241)), 400);
  for (const dataUrl of ['data:text/plain;base64,QQ==', 'data:audio/webm;base64,AA&=', 'data:audio/wav;base64,']) {
    await api('putClip', clip(f, '2026-01-01', '', dataUrl), 400);
  }
  const upload = n => `data:audio/webm;codecs=opus;base64,${Buffer.alloc(n).toString('base64')}`;
  await api('putClip', clip(f, '2026-02-01', '', upload(MAX_AUDIO)));
  await api('putClip', clip(f, '2026-02-02', '', upload(MAX_AUDIO + 1)), 413);
  await api('transcribe', { token: p, dataUrl: wav }, 503);
  const endpoint = `${base}/api/fm`;
  for (const [options, expected] of [
    [{}, 405], [{ method: 'POST', body: 'hello' }, 415],
    [{ ...postBody({}), body: '{bad' }, 400], [postBody(null), 400],
    [{ ...postBody({}), body: ' '.repeat(960 * 1024 + 1) }, 413],
    [{ ...postBody({ op: 'capabilities' }), headers: { 'content-type': 'application/json', origin: 'https://elsewhere.invalid' } }, 403],
  ]) {
    const r = await fetch(endpoint, options);
    assert.equal(r.status, expected);
    assert.equal(typeof (await r.json()).error, 'string');
  }
});

test('expiry is fixed, request and creation budgets reset, and memory is reclaimed', async t => {
  let now = 0;
  const clock = () => now;
  const store = new MemoryStore({ clock, maxChars: wav.length });
  const { api } = await fixture(t, { store, clock });
  const { patientToken: p, familyToken: f } = await api('create');
  await api('putClip', clip(f, '2026-01-01'));
  await api('putClip', clip(f, '2026-01-02'), 503);
  for (let i = 0; i < 7; i++) await api('create');
  await api('create', {}, 429);
  now += 86_400_000;
  await api('create');
  const before = TTL * 1000 - 1;
  now = before;
  assert.equal((await api('status', { token: p })).clips.length, 1);
  now++;
  await api('status', { token: f }, 401);
  assert.equal(store.chars, 0);
});

test('pre-parse rate limit resets after its minute', async t => {
  let now = 0;
  const { api } = await fixture(t, { clock: () => now });
  for (let i = 0; i < 120; i++) await api('capabilities');
  await api('capabilities', {}, 429);
  now += 60_000;
  assert.equal((await api('capabilities')).pairing, true);
});

test('opt-in transcription requires patient authority, reserves exactly six upstream attempts and stores no audio', async t => {
  let calls = 0;
  const fetchImpl = async (url, init) => {
    assert.match(url, /^https:\/\/api\.groq\.com\//);
    assert.equal(init.headers.authorization, 'Bearer fake-key');
    assert.equal(init.body.get('model'), 'whisper-large-v3-turbo');
    assert.equal(init.body.get('file').type, 'audio/wav');
    assert.deepEqual(Buffer.from(await init.body.get('file').arrayBuffer()), Buffer.from('RIFF'));
    assert.ok(init.signal instanceof AbortSignal);
    calls++;
    return calls === 1 ? new Response('sensitive upstream message', { status: 500 })
      : Response.json({ text: ' A private reply. ' });
  };
  const store = new MemoryStore();
  const { api } = await fixture(t, { store, groqKey: 'fake-key', fetchImpl });
  assert.equal((await api('capabilities')).transcription, true);
  const { patientToken: p, familyToken: f } = await api('create');
  const args = { token: p, dataUrl: wav };
  await api('transcribe', { ...args, token: f }, 403);
  await api('transcribe', { ...args, token: p.replace(/^p\.[^.]+/, 'p.' + '0'.repeat(32)) }, 401);
  assert.doesNotMatch((await api('transcribe', args, 502)).error, /sensitive/);
  for (let i = 0; i < 5; i++) assert.deepEqual(await api('transcribe', args), { text: 'A private reply.' });
  await api('transcribe', args, 429);
  assert.equal(calls, 6);
  assert.equal(store.chars, 0);
  assert.deepEqual(await api('status', { token: f }), { receipt: null, clips: [] });
});

test('local server serves only public files, including audio byte ranges and HEAD', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'safetrase-relay-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, 'public');
  await mkdir(root);
  await writeFile(join(root, 'index.html'), 'test-home');
  await writeFile(join(root, 'sample.wav'), 'abcdefgh');
  await writeFile(join(dir, '.env'), 'private');
  const { base } = await fixture(t, { root });
  assert.equal(await (await fetch(base)).text(), 'test-home');
  const lan = await (await fetch(`${base}/api/lan`)).json();
  assert.ok(lan.origin === null || /^http:\/\/[\d.]+:\d+$/.test(lan.origin));
  assert.equal((await fetch(`${base}/api/lan`, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 404);
  const head = await fetch(`${base}/sample.wav`, { method: 'HEAD' });
  assert.equal(head.headers.get('content-type'), 'audio/wav');
  assert.equal(await head.text(), '');
  const range = await fetch(`${base}/sample.wav`, { headers: { range: 'bytes=2-4' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-range'), 'bytes 2-4/8');
  assert.equal(await range.text(), 'cde');
  assert.equal((await fetch(`${base}/sample.wav`, { headers: { range: 'bytes=99-' } })).status, 416);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  assert.equal((await fetch(`${base}/server/relay.mjs`)).status, 404);
});

// Optional real-engine test. Never connects to a configured/production DB.
// REDIS_TEST_SERVER and REDIS_TEST_CLI name disposable local Redis executables.
test('hosted Lua executes atomically across independent function instances in Redis', {
  skip: !(process.env.REDIS_TEST_SERVER && process.env.REDIS_TEST_CLI), timeout: 25_000,
}, async t => {
  const unused = createServer().listen(0, '127.0.0.1');
  await once(unused, 'listening');
  const port = String(unused.address().port);
  await new Promise(resolve => unused.close(resolve));
  const scratch = await mkdtemp(join(tmpdir(), 'safetrase-redis-'));
  const redis = spawn(process.env.REDIS_TEST_SERVER,
    ['--bind', '127.0.0.1', '--port', port, '--save', '', '--appendonly', 'no'],
    { windowsHide: true, stdio: 'ignore', cwd: scratch });
  const closed = once(redis, 'exit');
  t.after(async () => { redis.kill(); await closed; await rm(scratch, { recursive: true, force: true }); });
  const exec = promisify(execFile);
  const command = async args => (await exec(process.env.REDIS_TEST_CLI, ['-p', port, '--raw', ...args],
    { windowsHide: true, timeout: 2000, maxBuffer: 2 * 1024 * 1024 })).stdout.trim();
  let ready = false;
  for (let i = 0; i < 50 && !ready; i++) {
    try { ready = await command(['PING']) === 'PONG'; } catch { /* starting */ }
    if (!ready) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(ready, 'Redis must be listening');
  // Recreate only the REST envelope, not Redis semantics. Lua, expiry, auth,
  // and overlapping writes run on the real Redis server.
  const fetchImpl = async (_, init) => Response.json({ result: await command(JSON.parse(init.body)) });
  const config = { UPSTASH_REDIS_REST_URL: 'https://test.invalid', UPSTASH_REDIS_REST_TOKEN: 'secret' };
  const a = (await fixture(t, {}, hostedHandler(config, fetchImpl))).api;
  const b = (await fixture(t, {}, hostedHandler(config, fetchImpl))).api;
  let toggle = false;
  await exercisePair((...args) => ((toggle = !toggle) ? a : b)(...args));
  const { patientToken: p, familyToken: f } = await a('create');
  const key = `{safetrase-fm:v1}:s:${p.split('.')[1]}`;
  const ttl = Number(await command(['TTL', key]));
  assert.ok(ttl > TTL - 10 && ttl <= TTL);
  await Promise.all(Array.from({ length: 31 }, (_, i) => (i % 2 ? a : b)('putClip', clip(f, `2026-01-${String(i + 1).padStart(2, '0')}`))));
  await a('putClip', clip(f, '2026-02-01'), 409);
  assert.equal((await b('status', { token: p })).clips.length, 31);
  await command(['EXPIRE', key, '0']);
  await b('status', { token: p }, 401);
  let now;
  const clock = () => now;
  const replica = () => makeHandler({ hosted: true, clock, store: new UpstashStore(config.UPSTASH_REDIS_REST_URL, 'secret', fetchImpl) });
  const first = (await fixture(t, {}, replica())).api;
  const second = (await fixture(t, {}, replica())).api;
  await exerciseCallback((...args) => ((toggle = !toggle) ? first : second)(...args), iso => { now = Date.parse(iso); });
});

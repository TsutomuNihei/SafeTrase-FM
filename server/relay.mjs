import { randomBytes } from 'node:crypto';
import { ApiError, authenticate, credentials, digest, fail, MAX_AUDIO } from './state.mjs';

const BODY_BYTES = 960 * 1024;
const bad = message => { throw new ApiError(400, message); };
const invalidDay = () => bad('Use a valid calendar day in YYYY-MM-DD format.');

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) invalidDay();
  const date = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalidDay();
  return value;
}

function fields(obj, allowed) {
  if (Object.keys(obj).some(k => !allowed.includes(k))) bad('Unexpected field.');
}

function timeZone(zone) {
  // Recent Intl versions also accept numeric offsets, which are not named
  // zones and cannot follow future changes to local calendar boundaries.
  if (typeof zone !== 'string' || zone.length > 128 || !/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(zone)) {
    bad('Use a valid IANA time zone.');
  }
  try { return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; }
  catch { bad('Use a valid IANA time zone.'); }
}

function callbackPhone(value = '') {
  if (typeof value !== 'string' || value.length > 64) bad('Invalid callback number.');
  const text = value.trim();
  if (!text) return '';
  if (!/^\+?[\d ()\-.]+$/.test(text)) bad('Invalid callback number.');
  const number = text.replace(/[ ()\-.]/g, '').replace(/^00/, '+');
  if (!/^(?:\+[1-9]\d{6,14}|\d{7,15})$/.test(number) || /^\+?(\d)\1+$/.test(number)) {
    bad('Use a full callback number, not a short code.');
  }
  return number;
}

function callbackRule(body) {
  fields(body, ['op', 'token', 'rule', 'zone']);
  if (body.rule === null) {
    if (Object.hasOwn(body, 'zone')) timeZone(body.zone);
    return null;
  }
  const r = body.rule;
  if (!r || typeof r !== 'object' || Array.isArray(r)) bad('Expected a callback rule or null.');
  fields(r, ['days', 'phone']);
  if (!Number.isInteger(r.days) || r.days < 1 || r.days > 14) bad('Callback days must be an integer from 1 to 14.');
  return { days: r.days, phone: callbackPhone(r.phone), zone: timeZone(body.zone) };
}

function audio(value) {
  if (typeof value !== 'string') bad('An audio data URL is required.');
  if (value.length > 4 * Math.ceil(MAX_AUDIO / 3) + 128) throw new ApiError(413, 'Audio exceeds 700 KiB.');
  const comma = value.indexOf(',');
  if (comma < 0 || comma > 127) bad('Invalid audio data URL.');
  const header = value.slice(0, comma);
  const match = /^data:(audio\/(?:webm|ogg|mp4|m4a|x-m4a|wav|wave|x-wav|mpeg|mp3|aac|flac))(?:;codecs=["']?[a-z0-9._,-]{1,48}["']?)?;base64$/i.exec(header);
  if (!match) bad('Unsupported audio format.');
  const base64 = value.slice(comma + 1);
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) bad('Invalid base64 audio.');
  if (Buffer.byteLength(base64, 'base64') > MAX_AUDIO) throw new ApiError(413, 'Audio exceeds 700 KiB.');
  return { mime: match[1].toLowerCase(), base64 };
}

// Bound both limiter memory and per-process traffic before JSON parsing or a
// paid network call. The hosted store enforces shared creation/audio quotas.
function makeLimiter(clock) {
  const ips = new Map();
  let all = 0, reset = -Infinity;
  return source => {
    const now = clock();
    if (now >= reset) { ips.clear(); all = 0; reset = now + 60_000; }
    if (++all > 600) fail('limited');
    const n = (ips.get(source) ?? 0) + 1;
    ips.set(source, n);
    if (n > 120) fail('limited');
  };
}

function sizeCheck(bytes) { if (bytes > BODY_BYTES) throw new ApiError(413, 'Request exceeds 960 KiB.'); }
async function jsonBody(req) {
  sizeCheck(Number(req.headers['content-length'] || 0));
  let raw;
  // Vercel may have parsed the body; local IncomingMessage is a stream.
  try { raw = req.body; } catch { bad('Invalid JSON body.'); }
  if (raw === undefined) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > BODY_BYTES) { req.resume(); sizeCheck(bytes); }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    raw = Buffer.concat(chunks).toString('utf8');
  } else if (Buffer.isBuffer(raw)) {
    sizeCheck(raw.length); raw = raw.toString('utf8');
  }
  if (typeof raw === 'string') {
    sizeCheck(Buffer.byteLength(raw));
    try { raw = JSON.parse(raw); } catch { bad('Invalid JSON body.'); }
  } else {
    sizeCheck(Buffer.byteLength(JSON.stringify(raw) ?? ''));
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Expected a JSON object.');
  return raw;
}

async function groqText(key, { mime, base64 }, fetchImpl) {
  const ext = ({ 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/wav': 'wav', 'audio/wave': 'wav', 'audio/x-wav': 'wav' })[mime] ?? 'm4a';
  const form = new FormData();
  form.set('model', 'whisper-large-v3-turbo');
  form.set('response_format', 'json');
  form.set('file', new Blob([Buffer.from(base64, 'base64')], { type: mime }), `clip.${ext}`);
  const signal = AbortSignal.timeout(20_000);
  try {
    const response = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal, redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429) throw new ApiError(429, 'Transcription service is busy. Try again later.');
      if ([400, 413, 415, 422].includes(response.status)) throw new ApiError(422, 'The recording could not be transcribed.');
      throw new ApiError(502, 'Transcription service is unavailable.');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 64 * 1024) throw new ApiError(502, 'Transcription response was too large.');
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof data.text !== 'string') throw new Error('Invalid response');
    return { text: data.text.trim() };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(signal.aborted ? 504 : 502, signal.aborted ? 'Transcription timed out.' : 'Transcription service is unavailable.');
  }
}

export function makeHandler({ store = null, groqKey = '', hosted = false, clock = store?.clock ?? Date.now, fetchImpl = fetch } = {}) {
  const admit = makeLimiter(clock);
  let activeTranscriptions = 0;
  const roles = new Map([['status', null], ['clip', null], ['receipt', 'p'], ['revoke', 'p'],
    ['putClip', 'f'], ['transcribe', 'p'], ['getCallback', 'p'], ['setCallback', 'p']]);
  return async function handler(req, res) {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    try {
      if (req.method !== 'POST') { res.setHeader('allow', 'POST'); throw new ApiError(405, 'Use POST.'); }
      let sameOrigin = !req.headers.origin;
      if (!sameOrigin) {
        try {
          const origin = new URL(req.headers.origin);
          sameOrigin = ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host
            && (hosted ? origin.protocol === 'https:' : origin.protocol === 'http:');
        } catch { /* malformed or opaque origin */ }
      }
      if (!sameOrigin || req.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, 'Use the same-origin relay.');
      if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw new ApiError(415, 'Use application/json.');
      }
      const peer = hosted && (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for']);
      const source = digest(String(peer || req.socket?.remoteAddress || 'local').split(',')[0].trim());
      admit(source);
      const body = await jsonBody(req);
      const { op } = body;
      let result;
      if (op === 'capabilities') {
        result = { pairing: Boolean(store), transcription: Boolean(store && groqKey) };
      } else {
        if (op !== 'create' && !roles.has(op)) bad('Unknown operation.');
        if (!store) fail('unavailable');
        if (op === 'create') {
          const caps = credentials();
          await store.create(caps, source);
          result = { patientToken: caps.patientToken, familyToken: caps.familyToken };
        } else {
          const auth = authenticate(body.token, roles.get(op));
          if (op === 'receipt') {
            fields(body, ['op', 'token', 'day']);
            result = await store.run(auth, op, { day: day(body.day) });
          }
          if (op === 'status') {
            fields(body, ['op', 'token']);
            result = await store.run(auth, op, { now: clock() });
          }
          if (op === 'revoke') result = await store.run(auth, op);
          if (op === 'getCallback') {
            fields(body, ['op', 'token']);
            result = await store.run(auth, op);
          }
          if (op === 'setCallback') result = await store.run(auth, op, { rule: callbackRule(body), now: clock() });
          if (op === 'clip') {
            if (typeof body.id !== 'string' || !/^[a-f0-9]{32}$/.test(body.id)) bad('Invalid clip ID.');
            result = await store.run(auth, op, { id: body.id });
          }
          if (op === 'putClip') {
            const date = day(body.day);
            if (typeof body.caption !== 'string' || body.caption.length > 240) bad('Caption must be at most 240 characters.');
            // Redis's Lua JSON library expects valid Unicode.
            if (!body.caption.isWellFormed()) bad('Invalid caption text.');
            audio(body.dataUrl);
            result = await store.run(auth, op, { day: date, id: randomBytes(16).toString('hex'),
              caption: body.caption.trim(), dataUrl: body.dataUrl });
          }
          if (op === 'transcribe') {
            if (!groqKey) throw new ApiError(503, 'Transcription is not configured.');
            const recording = audio(body.dataUrl);
            if (activeTranscriptions >= 4) fail('limited');
            activeTranscriptions++;
            try {
              await store.run(auth, op); // Reserve BEFORE contacting Groq; never send audio to session storage.
              result = await groqText(groqKey, recording, fetchImpl);
            } finally { activeTranscriptions--; }
          }
        }
      }
      res.end(JSON.stringify(result));
    } catch (e) {
      const safe = e instanceof ApiError;
      res.statusCode = safe ? e.status : 500;
      res.end(JSON.stringify({ error: safe ? e.message : 'Unexpected relay error.' }));
    }
  };
}

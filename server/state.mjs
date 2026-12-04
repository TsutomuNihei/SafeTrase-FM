import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const TTL = 30 * 24 * 60 * 60;
export const MAX_AUDIO = 700 * 1024;
export const MAX_CLIPS = 31;
export const TRANSCRIPTIONS = 6;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const errors = {
  invalid: [401, 'Pairing code is invalid, expired or revoked.'],
  forbidden: [403, 'This pairing code cannot perform that action.'],
  missing: [404, 'Clip not found.'],
  full: [409, 'This pairing already has 31 dates. Replace a clip on an existing date.'],
  limited: [429, 'Request limit reached. Try again later.'],
  quota: [429, 'Transcription allowance for this pairing is used up.'],
  capacity: [503, 'Relay storage is full. Try again later.'],
  unavailable: [503, 'Pairing service is unavailable.'],
};

export function fail(code) { throw new ApiError(...errors[code]); }
export function digest(value) { return createHash('sha256').update(value).digest('hex'); }
export function credentials() {
  const sid = randomBytes(16).toString('hex');
  const make = role => `${role}.${sid}.${randomBytes(32).toString('base64url')}`;
  return { sid, patientToken: make('p'), familyToken: make('f') };
}
export function authenticate(token, permittedRole) {
  if (typeof token !== 'string') fail('invalid');
  const match = /^([pf])\.([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) fail('invalid');
  const [, role, sid] = match;
  if (permittedRole && role !== permittedRole) fail('forbidden');
  return { sid, role, proof: digest(token) };
}

const DAY = 86400;
const MAX_TRANSFERS = 512; // Successful clip GET/PUT admissions per project / 24h.
const PROJECT_TRANSCRIPTIONS = 24;

function tick(state, now, seconds, limit) {
  if (now >= state.until) { state.until = now + seconds * 1000; state.n = 0; }
  if (state.n >= limit) fail('limited');
  state.n++;
}
const bucket = () => ({ n: 0, until: 0 });

// Each operation is synchronous: checking limits, mutating and reading results
// cannot interleave with another request in the local Node process.
export class MemoryStore {
  constructor({ clock = Date.now, maxChars = 64 * 1024 * 1024 } = {}) {
    this.clock = clock;
    this.maxChars = maxChars;
    this.sessions = new Map();
    this.chars = 0;
    this.creates = bucket();
    this.transfers = bucket();
    this.transcriptions = bucket();
    this.sources = new Map();
  }
  discard(id, session) { this.chars -= session.chars; this.sessions.delete(id); }
  sweep(now = this.clock()) {
    for (const [id, s] of this.sessions) if (s.until <= now) this.discard(id, s);
    for (const [source, b] of this.sources) if (b.until <= now) this.sources.delete(source);
  }
  create({ sid, patientToken, familyToken }, source) {
    const now = this.clock();
    this.sweep(now);
    if (this.sessions.size >= 128) fail('capacity');
    if (this.sessions.has(sid)) fail('unavailable');
    if (this.creates.until > now && this.creates.n >= 24) fail('limited');
    const ip = this.sources.get(source) ?? bucket();
    tick(ip, now, DAY, 8);
    this.sources.set(source, ip);
    tick(this.creates, now, DAY, 24);
    this.sessions.set(sid, {
      p: digest(patientToken), f: digest(familyToken), until: now + TTL * 1000,
      receipt: null, clips: new Map(), chars: 0, usage: 0, rate: bucket(),
    });
  }
  run({ sid, role, proof }, op, { day, id, caption, dataUrl } = {}) {
    const s = this.sessions.get(sid);
    const now = this.clock();
    if (s && s.until <= now) this.discard(sid, s);
    if (!s || s.until <= now || !timingSafeEqual(Buffer.from(proof), Buffer.from(s[role]))) fail('invalid');
    if (op === 'revoke') { this.discard(sid, s); return { ok: true }; }
    tick(s.rate, now, 60, 120);
    if (op === 'status') return {
      receipt: s.receipt && { day: s.receipt },
      clips: [...s.clips.values()].map(({ dataUrl: _, ...meta }) => meta).sort((a, b) => b.day.localeCompare(a.day)),
    };
    if (op === 'receipt') {
      if (!s.receipt || day > s.receipt) s.receipt = day;
      return { ok: true };
    }
    if (op === 'transcribe') {
      if (s.usage >= TRANSCRIPTIONS) fail('quota');
      tick(this.transcriptions, now, DAY, PROJECT_TRANSCRIPTIONS);
      s.usage++;
      return { ok: true };
    }
    if (op === 'clip') {
      const clip = [...s.clips.values()].find(c => c.id === id);
      if (!clip) fail('missing');
      tick(this.transfers, now, DAY, MAX_TRANSFERS);
      return clip;
    }
    if (op === 'putClip') {
      const old = s.clips.get(day);
      if (!old && s.clips.size >= MAX_CLIPS) fail('full');
      const delta = dataUrl.length - (old?.dataUrl.length ?? 0);
      if (this.chars + delta > this.maxChars) fail('capacity');
      tick(this.transfers, now, DAY, MAX_TRANSFERS);
      s.clips.set(day, { id, day, caption, dataUrl });
      this.chars += delta;
      s.chars += delta;
      return { ok: true, id };
    }
    throw new Error('Unknown store operation');
  }
}

// All session data lives in ONE hash with ONE fixed expiry. Only the small
// JSON metadata array is read for status. Audio is always fetched by clip ID.
// Redis serializes the whole script, including revoke, replacement and quota.
export const LUA = `
local key, project, source, transfers, transcriptions = unpack(KEYS)
local op, role, proof, arg, id, caption, audio = unpack(ARGV)
local function err(code) return cjson.encode({err=code}) end
local function inc(k,seconds)
  if redis.call('INCR',k)==1 then redis.call('EXPIRE',k,seconds) end
end
local function exhausted(k,limit) return tonumber(redis.call('GET',k) or '0')>=limit end
if op=='create' then
  if exhausted(project,24) or exhausted(source,8) then return err('limited') end
  if redis.call('EXISTS',key)==1 then return err('unavailable') end
  inc(project,86400); inc(source,86400)
  redis.call('HSET',key,'p',proof,'f',arg,'clips','[]')
  redis.call('EXPIRE',key,${TTL})
  return '{"ok":true}'
end
if redis.call('HGET',key,role)~=proof then return err('invalid') end
if op=='revoke' then redis.call('DEL',key); return '{"ok":true}' end
local now=tonumber(redis.call('TIME')[1])
local untilAt=tonumber(redis.call('HGET',key,'rateUntil') or '0')
if op=='authorizeUpload' then
  if exhausted(transfers,${MAX_TRANSFERS}) or (now<untilAt and tonumber(redis.call('HGET',key,'rate') or '0')>=120) then return err('limited') end
  return '{"ok":true}'
end
if now>=untilAt then redis.call('HSET',key,'rateUntil',now+60,'rate',0) end
if tonumber(redis.call('HGET',key,'rate') or '0')>=120 then return err('limited') end
redis.call('HINCRBY',key,'rate',1)
if op=='status' then
  local day=redis.call('HGET',key,'receipt')
  return '{"receipt":'..(day and cjson.encode({day=day}) or 'null')..',"clips":'..redis.call('HGET',key,'clips')..'}'
elseif op=='receipt' then
  local old=redis.call('HGET',key,'receipt')
  if not old or old<arg then redis.call('HSET',key,'receipt',arg) end
elseif op=='transcribe' then
  if tonumber(redis.call('HGET',key,'usage') or '0')>=${TRANSCRIPTIONS} then return err('quota') end
  if exhausted(transcriptions,${PROJECT_TRANSCRIPTIONS}) then return err('limited') end
  inc(transcriptions,86400)
  redis.call('HINCRBY',key,'usage',1)
elseif op=='putClip' or op=='clip' then
  local clips=cjson.decode(redis.call('HGET',key,'clips'))
  local slot,old
  for i,clip in ipairs(clips) do
    if (op=='putClip' and clip.day==arg) or (op=='clip' and clip.id==id) then slot=i; old=clip; break end
  end
  if op=='clip' and not old then return err('missing') end
  if op=='putClip' and not old and #clips>=${MAX_CLIPS} then return err('full') end
  if exhausted(transfers,${MAX_TRANSFERS}) then return err('limited') end
  inc(transfers,86400)
  if op=='clip' then old.dataUrl=redis.call('HGET',key,'a:'..id); return cjson.encode(old) end
  if old then redis.call('HDEL',key,'a:'..old.id) end
  clips[slot or #clips+1]={id=id,day=arg,caption=caption}
  table.sort(clips,function(a,b) return a.day>b.day end)
  redis.call('HSET',key,'clips',cjson.encode(clips),'a:'..id,audio)
  return cjson.encode({ok=true,id=id})
end
return '{"ok":true}'
`;

export class UpstashStore {
  constructor(url, token, fetchImpl = fetch) {
    this.url = url;
    this.token = token;
    this.fetch = fetchImpl;
  }
  async eval(sid, source, args) {
    const prefix = '{safetrase-fm:v1}:';
    let result;
    try {
      const response = await this.fetch(this.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(['EVAL', LUA, '5', `${prefix}s:${sid}`, `${prefix}creates`,
          `${prefix}src:${source}`, `${prefix}transfers`, `${prefix}transcriptions`, ...args]),
      });
      if (!response.ok) { await response.body?.cancel(); fail('unavailable'); }
      const body = await response.json();
      if (typeof body.result !== 'string') fail('unavailable');
      result = JSON.parse(body.result);
    } catch { fail('unavailable'); }
    if (result?.err) fail(Object.hasOwn(errors, result.err) ? result.err : 'unavailable');
    if (!result || typeof result !== 'object') fail('unavailable');
    return result;
  }
  create({ sid, patientToken, familyToken }, source) {
    return this.eval(sid, source, ['create', '', digest(patientToken), digest(familyToken), '', '', '']);
  }
  async run({ sid, role, proof }, op, args = {}) {
    // Forged, revoked and over-quota capabilities cannot send a large payload
    // to the database. The actual mutation authenticates again atomically.
    if (op === 'putClip') await this.eval(sid, '-', ['authorizeUpload', role, proof, '', '', '', '']);
    return this.eval(sid, '-', [op, role, proof, args.day ?? '', args.id ?? '', args.caption ?? '', args.dataUrl ?? '']);
  }
}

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
const DAY_MS = DAY * 1000;

// Use UTC integers only to order *labels* on the Gregorian calendar. An
// actual day in the selected zone can be shorter/longer than 24h or absent.
function dateLabel(formatter, ms) {
  const parts = Object.fromEntries(formatter.formatToParts(ms).map(p => [p.type, p.value]));
  return Date.parse(`${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T00:00:00Z`);
}

function dayExists(formatter, label) {
  // Find any instant on this date. All IANA UTC offsets are under 24h.
  // In ordinary cases the very first probe (UTC noon) succeeds. No fixed
  // local hour, not even noon, is guaranteed to exist on a transition day.
  let low = label - DAY_MS, high = label + 2 * DAY_MS;
  while (low <= high) {
    const probe = Math.floor((low + high) / 2);
    const actual = dateLabel(formatter, probe);
    if (actual === label) return true;
    if (actual < label) low = probe + 1;
    else high = probe - 1;
  }
  return false;
}

// Private storage snapshot in; explicitly allowlisted HTTP response out.
// Both stores use this same projection. It performs no reads or writes.
function statusResult(receipt, clips, rule, enabledAt, now) {
  const result = { receipt: receipt ? { day: receipt } : null, clips };
  if (!rule) return result;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: rule.zone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const today = dateLabel(formatter, now);
  const start = dateLabel(formatter, enabledAt);
  const last = receipt ? Date.parse(receipt + 'T00:00:00Z') : -Infinity;
  // Today's receipt immediately clears a prompt. Err on the side of not
  // prompting if the latest shared receipt is ahead of the rule's local day.
  if (last >= today) return result;
  let missed = 0;
  for (let d = today - DAY_MS; d >= start; d -= DAY_MS) {
    if (!dayExists(formatter, d)) continue;
    if (d === last) break;
    if (++missed === rule.days) { result.callback = { phone: rule.phone }; break; }
  }
  return result;
}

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
  run({ sid, role, proof }, op, { day, id, caption, dataUrl, rule, now: calendarNow } = {}) {
    const s = this.sessions.get(sid);
    const now = this.clock();
    if (s && s.until <= now) this.discard(sid, s);
    if (!s || s.until <= now || !timingSafeEqual(Buffer.from(proof), Buffer.from(s[role]))) fail('invalid');
    if (op === 'revoke') { this.discard(sid, s); return { ok: true }; }
    tick(s.rate, now, 60, 120);
    if (op === 'setCallback' || op === 'getCallback') {
      if (role !== 'p') fail('forbidden');
      if (op === 'getCallback') return { rule: s.callback ? { days: s.callback.days, phone: s.callback.phone } : null };
      if (!rule) { delete s.callback; delete s.enabledAt; }
      else { s.enabledAt ??= calendarNow ?? now; s.callback = rule; }
      return { ok: true };
    }
    if (op === 'status') return statusResult(s.receipt,
      [...s.clips.values()].map(({ dataUrl: _, ...meta }) => meta).sort((a, b) => b.day.localeCompare(a.day)),
      s.callback, s.enabledAt, calendarNow ?? now);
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

// All session data lives in ONE hash with ONE fixed expiry. Status reads
// only small metadata fields. Audio is always fetched by clip ID.
// Redis serializes the whole script, including revoke, replacement and quota.
export const LUA = `
local key, project, source, transfers, transcriptions = unpack(KEYS)
local op, role, proof, arg, id, caption, audio, enabledAtMs = unpack(ARGV)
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
  local rule=redis.call('HGET',key,'callback')
  -- This snapshot is internal to the relay, never returned as the HTTP status.
  return '{"day":'..(day and cjson.encode(day) or 'null')..',"clips":'..redis.call('HGET',key,'clips')..
    ',"rule":'..(rule or 'null')..',"enabledAt":'..(redis.call('HGET',key,'enabledAt') or 'null')..'}'
elseif op=='setCallback' or op=='getCallback' then
  if role~='p' then return err('forbidden') end
  if op=='getCallback' then
    local raw=redis.call('HGET',key,'callback')
    if not raw then return '{"rule":null}' end
    local rule=cjson.decode(raw)
    return cjson.encode({rule={phone=rule.phone,days=rule.days}})
  elseif arg=='' then
    redis.call('HDEL',key,'callback','enabledAt')
  else
    redis.call('HSETNX',key,'enabledAt',enabledAtMs)
    redis.call('HSET',key,'callback',arg)
  end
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
    if (op === 'setCallback') return this.eval(sid, '-', [op, role, proof,
      args.rule ? JSON.stringify(args.rule) : '', '', '', '', String(args.now ?? Date.now())]);
    const result = await this.eval(sid, '-', [op, role, proof, args.day ?? '', args.id ?? '', args.caption ?? '', args.dataUrl ?? '']);
    if (op === 'status') return statusResult(result.day, result.clips, result.rule, result.enabledAt, args.now ?? Date.now());
    return result;
  }
}

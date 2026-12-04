// Family capability only. The receiver never reads diary data or stores its token.
import { dayKey, isDayKey, prettyDay } from './data.js';

const MAX_BYTES = 700 * 1024;
const RECORD_SECONDS = 45;
const POLL_MS = 25_000;
const DEMO_POLL_MS = 1500;
const DEMO_WINDOW_MS = 5 * 60_000;
const DEFAULT_CAPTION = 'A voice note from home';
const FILE_TYPES = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', wav: 'audio/wav',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm',
  aac: 'audio/aac', flac: 'audio/flac',
};
const TYPE_ALIASES = {
  'audio/mp3': 'audio/mpeg', 'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4',
  'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/vnd.wave': 'audio/wav',
  'audio/x-flac': 'audio/flac', 'audio/x-aac': 'audio/aac',
};
const AUDIO_TYPES = new Set(Object.values(FILE_TYPES));

export function deliveryDays(today = new Date()) {
  const date = new Date(today);
  date.setHours(12, 0, 0, 0);
  return Array.from({ length: 31 }, (_, index) => {
    const value = dayKey(date);
    const relative = index === 0 ? 'Today · ' : index === 1 ? 'Tomorrow · ' : '';
    date.setDate(date.getDate() + 1);
    return { value, label: relative + prettyDay(value) };
  });
}
function audioType(type) {
  const bare = (type || '').toLowerCase().split(';')[0].trim();
  const normalized = TYPE_ALIASES[bare] || bare;
  return AUDIO_TYPES.has(normalized) ? normalized : '';
}
function safeAudioUrl(url) {
  if (typeof url !== 'string' || url.length > 4 * Math.ceil(MAX_BYTES / 3) + 128) return false;
  const comma = url.indexOf(',');
  if (comma < 0 || comma > 127) return false;
  const header = /^data:(audio\/[\w.+-]+)(?:;codecs=[\w."-]+)?;base64$/i.exec(url.slice(0, comma));
  const encoded = url.slice(comma + 1);
  return !!(header && audioType(header[1]) && encoded.length && encoded.length % 4 === 0 &&
    /^[a-z\d+/]+={0,2}$/i.test(encoded) &&
    encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0) <= MAX_BYTES);
}
function dataUrlFor(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onabort = reader.onerror = () => reject(new Error('The audio could not be read. Please choose the file again.'));
    reader.readAsDataURL(blob);
  });
}
function deadline(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

const paths = {
  heart: '<path d="M20.5 4.8a5.3 5.3 0 0 0-7.5 0l-1 1-1-1a5.3 5.3 0 0 0-7.5 7.5l8.5 8.3 8.5-8.3a5.3 5.3 0 0 0 0-7.5Z"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  play: '<path d="m8 4 12 8-12 8z"/>',
  note: '<path d="M9 17V6l11-3v11M9 9l11-3"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/>',
};
const icon = (name) => `<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
function audioPlayer(label) {
  const audio = document.createElement('audio');
  audio.controls = true;
  audio.preload = 'metadata';
  audio.setAttribute('aria-label', label);
  return audio;
}
function releasePlayer(player) {
  if (!player) return;
  player.pause();
  player.removeAttribute('src');
  player.load();
  player.remove();
}

export function mountFamily(root, { token, api, local, notify }) {
  const page = document.createElement('div');
  page.className = 'fm-family';
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./family.css', import.meta.url).href;
  // Only static markup and known SVGs go here. All API and user text uses textContent.
  page.innerHTML = `
    <header class="fmf-intro">
      <div class="fmf-kicker"><span class="fmf-rule"></span> The family edition</div>
      <span class="fmf-mode"><span class="fmf-dot"></span><span data-el="mode"></span></span>
      <h1>The family room<span>.</span></h1>
      <p class="fmf-deck">See Sarah’s check-in. Leave a voice note.</p>
    </header>
    <div class="fmf-layout">
      <aside class="fmf-side" aria-label="Check-in receiver">
        <section class="fmf-receipt" aria-label="Latest check-in">
          <div class="fmf-receipt-art" aria-hidden="true">${icon('heart')}</div>
          <p class="fmf-kicker">Latest check-in</p>
          <h2 data-el="receipt">Checking for a receipt…</h2>
          <time data-el="receiptDate" hidden></time>
          <p class="fmf-receipt-foot">Receipts show the date, not Sarah’s answers.</p>
        </section>
        <section class="fmf-receiver">
          <h2>About this link</h2>
          <p data-el="receiverHelp"></p>
          <p>Updates appear while this page is open and visible. No push notifications.</p>
          <p class="fmf-connection" data-el="connection">Connecting…</p>
          <button type="button" class="fmf-text-btn" data-el="refresh" hidden>Check again</button>
        </section>
      </aside>
      <section class="fmf-studio" aria-label="Voice studio">
        <p class="fmf-kicker"><span class="fmf-rule"></span> Voice studio</p>
        <h2>Leave a voice note<span>.</span></h2>
        <form data-el="form">
          <div class="fmf-step-title"><span>01</span><h3>Make your message</h3></div>
          <p class="fmf-hint">Record up to ${RECORD_SECONDS} seconds or upload audio (700 KB max).</p>
          <div class="fmf-audio-actions">
            <button type="button" class="fmf-btn fmf-record" data-el="record">${icon('mic')}<span data-el="recordLabel">Record audio</span></button>
            <button type="button" class="fmf-btn fmf-upload" data-el="upload">${icon('upload')} Choose audio file</button>
            <input data-el="file" type="file" accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.webm,.aac,.flac" hidden>
          </div>
          <p class="fmf-hint fmf-feedback" data-el="micNote" role="status"></p>
          <div class="fmf-preview" data-el="preview" hidden>
            <div class="fmf-preview-heading"><span>${icon('note')} Preview your note</span><button type="button" class="fmf-text-btn" data-el="discard">Discard</button></div>
            <div data-el="draftPlayer"></div>
          </div>
          <div class="fmf-step-title fmf-divider"><span>02</span><h3>Schedule your note</h3></div>
          <label class="fmf-field"><span>Delivery date</span><select data-el="day" aria-describedby="fmf-day-help" required></select></label>
          <p class="fmf-hint" id="fmf-day-help">DD/MM/YYYY · Today or the next 30 days. Saving replaces any note for that date.</p>
          <label class="fmf-field"><span>Message description <small>(optional, 240 characters)</small></span><textarea rows="2" data-el="caption" maxlength="240" placeholder="A few words about your message"></textarea></label>
          <p class="fmf-hint">If blank: “${DEFAULT_CAPTION}”.</p>
          <div class="fmf-save-row"><button type="submit" class="fmf-btn fmf-save" data-el="save">${icon('calendar')}<span data-el="saveLabel">Schedule message</span></button></div>
          <p class="fmf-feedback" data-el="formNote" role="status"></p>
        </form>
      </section>
      <section class="fmf-shelf" aria-label="Saved messages">
        <p class="fmf-kicker"><span class="fmf-rule"></span> Message shelf</p>
        <h2>Scheduled notes<span>.</span></h2>
        <p class="fmf-empty" data-el="empty">Checking for saved messages…</p>
        <ul class="fmf-clip-list" data-el="list"></ul>
        <p class="fmf-feedback" data-el="playNote" role="status"></p>
      </section>
    </div>
    <div class="fmf-sr" data-el="announcer" role="status" aria-live="polite" aria-atomic="true"></div>`;
  if (![...document.querySelectorAll('link[rel~="stylesheet"]')].some(link => link.href === sheet.href)) page.prepend(sheet);
  root.append(page);
  const el = Object.fromEntries([...page.querySelectorAll('[data-el]')].map(e => [e.dataset.el, e]));
  const previewMode = local === true;
  el.mode.textContent = previewMode ? 'Same-device preview' : 'Family receiver';
  el.receiverHelp.textContent = previewMode
    ? 'This preview stays in this browser. No one else is notified.'
    : 'Anyone with this link can see shared receipts, listen to notes and schedule them. Sarah’s diary stays private.';
  let closed = false, saving = false, draft = null, recording = null;
  let fastUntil = Date.now() + DEMO_WINDOW_MS;
  let pollTimer = 0, checking = false, checkAgain = false, failures = 0;
  let lastReceipt; // undefined = no successful baseline yet; null = confirmed empty receipt
  let shelfPlayer = null, playbackGeneration = 0, shelfActiveId = null;
  const rows = new Map();
  const recordingSupported = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  if (!recordingSupported) {
    el.micNote.textContent = window.isSecureContext
      ? 'Recording is unavailable in this browser. You can still choose an audio file.'
      : 'Recording needs HTTPS or localhost. You can still choose an audio file.';
  }
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function refreshDays() {
    const now = new Date();
    const prevStart = el.day.options[0]?.value;
    if (prevStart === dayKey(now)) return;
    const selected = el.day.value;
    const days = deliveryDays(now);
    el.day.replaceChildren(...days.map(({value, label}) => new Option(label, value)));
    if (days.some(d => d.value === selected)) el.day.value = selected;
    else if (prevStart && (draft || recording || saving || el.caption.value.trim())) {
      // An overnight draft must not silently move to a new delivery date.
      el.day.selectedIndex = -1;
      el.formNote.textContent = 'That delivery date has passed. Choose a new date.';
    }
    buttons();
  }
  function buttons() {
    const phase = recording?.phase;
    el.record.disabled = !recordingSupported || saving || phase === 'stopping';
    const labels = { permission: 'Cancel mic request', recording: 'Stop recording', stopping: 'Finishing…' };
    setText(el.recordLabel, labels[phase] || 'Record audio');
    el.record.classList.toggle('fmf-is-recording', phase === 'recording');
    el.upload.disabled = el.file.disabled = saving || !!phase;
    el.discard.disabled = saving || !!phase;
    el.day.disabled = el.caption.disabled = saving;
    el.save.disabled = !draft?.ready || saving || !!phase;
    const replacing = [...rows.values()].some(row => row.day.dateTime === el.day.value);
    setText(el.saveLabel, saving ? 'Saving…' : replacing ? 'Replace scheduled message' : 'Schedule message');
  }
  function clearDraft() {
    if (draft) {
      clearTimeout(draft.timer);
      releasePlayer(draft.player);
      URL.revokeObjectURL(draft.url);
      draft = null;
    }
    el.preview.hidden = true;
    el.file.value = '';
    buttons();
  }
  function useAudio(blob, type) {
    if (!blob.size) throw new Error('No audio was captured. Try again or choose a file.');
    if (blob.size > MAX_BYTES) throw new Error('That audio exceeds 700 KB. Try a shorter recording or a smaller file.');
    if (!type) throw new Error('Choose a supported audio file, such as MP3, M4A, WAV, Ogg, or WebM.');
    const normalized = blob.slice(0, blob.size, type);
    const url = URL.createObjectURL(normalized), player = audioPlayer('Preview your voice message');
    clearDraft();
    draft = { blob: normalized, url, player, ready: false };
    draft.timer = setTimeout(() => {
      if (draft?.player === player && !draft.ready) el.formNote.textContent = 'The preview has not loaded. Try playing it, or choose another audio file.';
    }, 15_000);
    player.addEventListener('loadedmetadata', () => {
      if (draft?.player !== player || closed) return;
      clearTimeout(draft.timer);
      draft.ready = true;
      buttons();
      el.formNote.textContent = 'Your audio is ready to preview.';
    });
    player.addEventListener('error', () => {
      if (draft?.player !== player || closed) return;
      clearTimeout(draft.timer);
      draft.ready = false;
      buttons();
      el.formNote.textContent = 'This audio cannot be previewed in this browser. Try an MP3 or another recording.';
    });
    player.src = url;
    el.draftPlayer.append(player);
    el.preview.hidden = false;
    el.formNote.textContent = 'Preparing your audio preview…';
    buttons();
  }
  function releaseTracks(stream) {
    stream?.getTracks().forEach(track => track.stop());
  }
  function retireRecording(session) {
    if (recording !== session) return;
    recording = null;
    clearTimeout(session.timer);
    const recorder = session.recorder;
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* Already stopped. */ }
    }
    releaseTracks(session.stream);
    session.chunks.length = 0;
    buttons();
  }
  function failRecording(session, message) {
    if (recording !== session) return;
    retireRecording(session);
    if (!closed) el.micNote.textContent = message;
  }
  function finishRecording() {
    const s = recording;
    if (!s || s.phase !== 'recording') return;
    clearTimeout(s.timer);
    s.phase = 'stopping';
    buttons();
    try {
      s.recorder.stop();
      releaseTracks(s.stream);
      s.timer = setTimeout(() => failRecording(s, 'The recording did not finish. Please try again or choose a file.'), 5000);
    } catch { failRecording(s, 'Recording stopped unexpectedly. Please try again or choose a file.'); }
  }
  async function record() {
    if (closed || saving || !recordingSupported) return;
    if (recording?.phase === 'permission') return failRecording(recording, 'Microphone request cancelled.');
    if (recording) return finishRecording();
    draft?.player.pause();
    shelfPlayer?.pause();
    const s = { phase: 'permission', chunks: [], size: 0 };
    recording = s;
    buttons();
    el.micNote.textContent = 'Waiting for microphone permission…';
    s.timer = setTimeout(() => failRecording(s, 'Microphone permission timed out. Try again or choose a file.'), 20_000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (closed || recording !== s) { releaseTracks(stream); return; }
      s.stream = stream;
      clearTimeout(s.timer);
      const supported = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
        .find(m => window.MediaRecorder.isTypeSupported?.(m));
      const options = supported ? { mimeType: supported, audioBitsPerSecond: 64_000 } : { audioBitsPerSecond: 64_000 };
      const recorder = new window.MediaRecorder(stream, options);
      s.recorder = recorder;
      recorder.ondataavailable = e => {
        if (recording !== s || !e.data?.size) return;
        s.size += e.data.size;
        if (s.size > MAX_BYTES) return failRecording(s, 'This recording exceeded 700 KB. Please record a shorter message.');
        s.chunks.push(e.data);
      };
      recorder.onerror = () => failRecording(s, 'The microphone stopped working. Try again or choose an audio file.');
      recorder.onstop = () => {
        if (recording !== s || closed) return;
        const type = audioType(recorder.mimeType || s.chunks[0]?.type);
        const blob = new Blob(s.chunks, { type });
        retireRecording(s);
        try {
          useAudio(blob, type);
          el.micNote.textContent = 'Recording finished. Your microphone is off.';
        } catch (e) { el.micNote.textContent = e.message; }
      };
      recorder.start(500);
      s.phase = 'recording';
      el.micNote.textContent = `Recording… Press Stop when you’re ready. Recording stops automatically at ${RECORD_SECONDS} seconds.`;
      buttons();
      s.timer = setTimeout(finishRecording, RECORD_SECONDS * 1000);
    } catch (e) {
      const message = e?.name === 'NotAllowedError' ? 'Microphone access was not allowed. You can choose an audio file instead.'
        : e?.name === 'NotFoundError' ? 'No microphone was found. Connect a microphone or choose an audio file.'
        : 'Recording could not start. Check your microphone or choose an audio file.';
      failRecording(s, message);
    }
  }

  function resetPlayback() {
    playbackGeneration++;
    const active = rows.get(shelfActiveId);
    if (active) {
      active.button.disabled = false;
      setText(active.buttonLabel, 'Listen');
    }
    shelfActiveId = null;
    releasePlayer(shelfPlayer);
    shelfPlayer = null;
  }
  async function listen(id) {
    resetPlayback();
    draft?.player.pause();
    const generation = playbackGeneration, row = rows.get(id);
    shelfActiveId = id;
    row.button.disabled = true;
    row.buttonLabel.textContent = 'Loading…';
    el.playNote.textContent = '';
    try {
      const result = await deadline(api('clip', { token, id }), 20_000, 'Loading timed out. Please try again.');
      if (closed || generation !== playbackGeneration) return;
      const url = typeof result === 'string' ? result : result?.dataUrl ?? result?.clip?.dataUrl;
      if (!safeAudioUrl(url)) throw new Error('This saved audio is unavailable or has an unsupported format.');
      const player = audioPlayer('Saved voice message');
      shelfPlayer = player;
      player.addEventListener('error', () => {
        if (generation === playbackGeneration) el.playNote.textContent = 'This browser cannot play this audio format.';
      });
      player.src = url;
      row.item.append(player);
      row.buttonLabel.textContent = 'Replay';
      row.button.disabled = false;
      try { await player.play(); } catch {
        if (!closed && generation === playbackGeneration && !player.error) el.playNote.textContent = 'Audio is ready. Press Play in the audio controls.';
      }
    } catch (e) {
      if (closed || generation !== playbackGeneration) return;
      resetPlayback();
      el.playNote.textContent = e?.message || 'Could not load the audio. Please try again.';
    }
  }
  function renderShelf(clips) {
    const sorted = clips.filter(c => typeof c?.id === 'string' && c.id && isDayKey(c.day))
      .sort((a, b) => a.day.localeCompare(b.day));
    const keep = new Set(sorted.map(c => c.id));
    for (const [id, row] of rows) {
      if (keep.has(id)) continue;
      if (shelfActiveId === id) resetPlayback();
      row.item.remove();
      rows.delete(id);
    }
    sorted.forEach((c, i) => {
      let row = rows.get(c.id);
      if (!row) {
        const item = document.createElement('li');
        item.innerHTML = `<div class="fmf-clip-copy"><time></time><p></p></div><button type="button" class="fmf-btn fmf-listen">${icon('play')}<span>Listen</span></button>`;
        const button = item.querySelector('button');
        const id = c.id;
        button.addEventListener('click', () => listen(id));
        row = { item, button, buttonLabel: button.querySelector('span'), day: item.querySelector('time'), caption: item.querySelector('p') };
        rows.set(id, row);
      }
      row.day.dateTime = c.day;
      const label = prettyDay(c.day);
      setText(row.day, label);
      setText(row.caption, typeof c.caption === 'string' && c.caption.trim() ? c.caption : DEFAULT_CAPTION);
      row.button.setAttribute('aria-label', `Listen to message for ${label}`);
      if (el.list.children[i] !== row.item) el.list.insertBefore(row.item, el.list.children[i] || null);
    });
    el.empty.hidden = sorted.length > 0;
    setText(el.empty, 'No voice notes scheduled.');
    buttons();
  }
  function renderStatus(status) {
    if (!status || !Array.isArray(status.clips) || !(status.receipt === null || isDayKey(status.receipt?.day))) {
      throw new Error('The receiver returned an incomplete update.');
    }
    const day = status.receipt?.day || null;
    const isNew = day && lastReceipt !== undefined && day !== lastReceipt;
    lastReceipt = day;
    setText(el.receipt, day ? 'Sarah checked in ✓' : 'No check-in yet.');
    el.receiptDate.hidden = !day;
    el.receiptDate.dateTime = day || '';
    setText(el.receiptDate, day ? prettyDay(day) : '');
    if (isNew) {
      const message = `Sarah checked in ✓ — ${prettyDay(day)}`;
      el.announcer.textContent = message;
      try { navigator.vibrate?.(100); } catch { /* Optional, not supported everywhere. */ }
    }
    renderShelf(status.clips);
  }
  async function refresh() {
    clearTimeout(pollTimer);
    if (closed || document.hidden) return;
    if (checking) { checkAgain = true; return; }
    checking = true;
    refreshDays();
    try {
      const status = await deadline(api('status', { token }), 15_000, 'Receiver update timed out.');
      if (closed || document.hidden) return;
      renderStatus(status);
      failures = 0;
      el.refresh.hidden = true;
      setText(el.connection, 'Receiver up to date');
    } catch (e) {
      if (closed || document.hidden) return;
      failures++;
      setText(el.connection, `Update unavailable. ${e?.message || 'Please check the connection.'} Retrying automatically.`);
      el.refresh.hidden = false;
      if (lastReceipt === undefined) {
        setText(el.receipt, 'Receipt unavailable.');
        setText(el.empty, 'Saved messages could not be loaded yet.');
      }
    } finally {
      checking = false;
      const interval = failures || Date.now() >= fastUntil ? POLL_MS : DEMO_POLL_MS;
      const wait = checkAgain ? 0 : Math.min(120_000, interval * 2 ** Math.min(failures, 3));
      checkAgain = false;
      if (!closed && !document.hidden) pollTimer = setTimeout(refresh, wait);
    }
  }
  function visibility() {
    if (document.hidden) {
      clearTimeout(pollTimer);
      if (recording?.phase === 'permission') failRecording(recording, 'Microphone request cancelled while the page was hidden.');
      else finishRecording();
    } else { fastUntil = Date.now() + DEMO_WINDOW_MS; refresh(); }
  }
  async function schedule(event) {
    event.preventDefault();
    if (!draft?.ready || saving || recording) return;
    refreshDays();
    const day = el.day.value;
    if (!isDayKey(day) || day < el.day.options[0].value || day > el.day.options[el.day.options.length - 1].value) {
      el.formNote.textContent = 'Choose a delivery date.';
      el.day.focus();
      return;
    }
    const caption = el.caption.value.trim() || DEFAULT_CAPTION;
    saving = true;
    buttons();
    el.formNote.textContent = 'Saving your voice note…';
    try {
      const dataUrl = await deadline(dataUrlFor(draft.blob), 15_000, 'Reading the audio timed out. Please try again.');
      if (closed) return;
      await deadline(api('putClip', { token, day, caption, dataUrl }), 35_000,
        'Saving timed out. Check the message shelf before trying again; the note may already have been saved.');
      if (closed) return;
      clearDraft();
      el.caption.value = '';
      el.formNote.textContent = `Message scheduled for ${prettyDay(day)}.`;
      if (typeof notify === 'function') {
        try { notify(el.formNote.textContent); } catch { /* The inline confirmation remains available. */ }
      }
    } catch (e) {
      if (!closed) el.formNote.textContent = e?.message || 'Your note could not be saved. Your draft is still here.';
    } finally {
      if (!closed) {
        saving = false;
        buttons();
        refresh();
      }
    }
  }
  el.record.addEventListener('click', record);
  el.upload.addEventListener('click', () => el.file.click());
  el.file.addEventListener('change', () => {
    const file = el.file.files?.[0];
    el.file.value = '';
    if (!file || saving || recording) return;
    const type = audioType(file.type) || ((!file.type || file.type === 'application/octet-stream') && FILE_TYPES[file.name.split('.').pop().toLowerCase()]);
    try { useAudio(file, type); }
    catch (e) { el.formNote.textContent = e.message; }
  });
  el.discard.addEventListener('click', () => {
    clearDraft();
    el.formNote.textContent = 'Audio discarded.';
    (recordingSupported ? el.record : el.upload).focus();
  });
  el.refresh.addEventListener('click', refresh);
  el.day.addEventListener('change', buttons);
  el.form.addEventListener('submit', schedule);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('online', refresh);
  refreshDays();
  refresh();

  return () => {
    if (closed) return;
    closed = true;
    clearTimeout(pollTimer);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('online', refresh);
    if (recording) retireRecording(recording);
    resetPlayback();
    clearDraft();
    page.remove();
  };
}

// Patient-side only. No relay operations, receipt reads, timers or notifications.
import {diaryDates, dayKey, esc, get, isDayKey, prettyDay, put} from './data.js';

const PLAN_KEY = 'carePlan';
const defaults = {
  schedule: 'as-needed', threshold: 3, startDay: '', first: 'sarah',
  sarahPhone: '', trustedName: '', trustedPhone: '', doctorPhone: '',
  doctorNote: '', emergencyName: '', emergencyPhone: '', emergencyNote: ''
};
const limits = {sarahPhone: 36, trustedName: 80, trustedPhone: 36, doctorPhone: 36,
  doctorNote: 500, emergencyName: 80, emergencyPhone: 36, emergencyNote: 500};
const validThreshold = n => Number.isInteger(n) && n >= 1 && n <= 365;

// Use UTC only to number civil date *labels*. Local midnights can be 23 or
// 25 hours apart; neither elapsed hours nor UTC date slicing measures local days.
function ordinal(day) {
  return isDayKey(day) ? Date.parse(`${day}T00:00:00Z`) / 86400000 : NaN;
}

function readPlan(value) {
  const plan = {...defaults};
  if (!value || typeof value !== 'object') return plan;
  if (value.schedule === 'daily') plan.schedule = 'daily';
  if (isDayKey(value.startDay)) plan.startDay = value.startDay;
  if (validThreshold(value.threshold)) plan.threshold = value.threshold;
  if (value.first === 'trusted') plan.first = 'trusted';
  for (const [field, max] of Object.entries(limits)) {
    if (typeof value[field] === 'string') plan[field] = value[field].trim().slice(0, max);
  }
  return plan;
}

// A draft may have been started yesterday and saved today. Count the save
// instant in this device's timezone; older day-only entries count as labelled.
function entryDay(entry) {
  const stamp = entry?.savedAt;
  if (typeof stamp === 'string') {
    if (isDayKey(stamp)) return stamp;
    if (isDayKey(stamp.slice(0, 10)) &&
        /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(stamp)) {
      const date = new Date(stamp);
      if (Number.isFinite(date.getTime())) return dayKey(date);
    }
  }
  return entry?.day;
}

export function careStatus(value, entries = [], today = dayKey()) {
  const plan = readPlan(value), end = ordinal(today), start = ordinal(plan.startDay);
  const none = {due: false, missed: 0};
  if (plan.schedule !== 'daily' || !Number.isFinite(start) || !Number.isFinite(end) || start > end) return none;
  let firstMissing = start;
  for (const entry of entries) {
    const saved = ordinal(entryDay(entry));
    if (saved === end) return none;
    if (saved >= start && saved < end) firstMissing = Math.max(firstMissing, saved + 1);
  }
  const missed = end - firstMissing;
  return {due: missed >= plan.threshold, missed};
}

// Never build a tel: link from arbitrary text or pass dial commands/extensions.
export function dialNumber(input) {
  if (typeof input !== 'string') return '';
  const s = input.trim();
  if (s.length > 36 || !/^\+?[\d ()\-.]+$/.test(s)) return '';
  const number = s.replace(/[ ()\-.]/g, '');
  return /^\+?\d{6,15}$/.test(number) ? number : '';
}

// The opt-in date belongs to the saved plan, not to an editable form field.
// Changing a threshold keeps it; disabling and later restarting begins afresh.
export function preparePlan(previous, input, today = dayKey()) {
  const old = readPlan(previous);
  if (!['daily', 'as-needed'].includes(input.schedule)) return {field: 'schedule', error: 'Choose a check-in schedule.'};
  const daily = input.schedule === 'daily';
  const threshold = daily ? Number(input.threshold) : old.threshold;
  if (!validThreshold(threshold)) return {field: 'threshold', error: 'Choose a whole number from 1 to 365 days.'};
  if (!['sarah', 'trusted'].includes(input.first)) return {field: 'first', error: 'Choose who you would like to call first.'};
  const plan = {...defaults, schedule: input.schedule, threshold, first: input.first,
    startDay: daily ? (old.schedule === 'daily' && old.startDay || today) : ''};
  for (const [field, max] of Object.entries(limits)) {
    const text = String(input[field] ?? '').trim();
    if (text.length > max) return {field, error: `Use ${max} characters or fewer.`};
    if (field.endsWith('Phone') && text && !dialNumber(text)) {
      return {field, error: 'Enter a phone number with 6–15 digits, or leave it blank. Spaces, brackets, hyphens and a leading + are fine.'};
    }
    plan[field] = text;
  }
  return {plan};
}

const days = n => `${n} ${n === 1 ? 'day' : 'days'}`;
const firstContact = p => p.first === 'sarah'
  ? {label: 'Call Sarah', phone: p.sarahPhone, detail: 'For a carer using Sarah’s device.'}
  : {label: `Call ${p.trustedName || 'my trusted contact'}`, phone: p.trustedPhone, detail: 'The person Sarah chose to call first.'};
function callLink(phone, label) {
  const number = dialNumber(phone);
  return number ? `<a class="btn care-call" href="tel:${number}">${esc(label)}</a>` : '';
}
const dialHelp = 'Tap to open the phone dialler on a supported device.';

export function mountDue(host, goSettings) {
  let version = 0, lastMarkup = '';
  const events = new AbortController(), options = {signal: events.signal};
  function hide() { host.hidden = true; lastMarkup = ''; host.replaceChildren(); }
  async function check() {
    const current = ++version;
    try {
      const plan = readPlan(await get('settings', PLAN_KEY));
      if (current !== version) return;
      if (!careStatus(plan).due) { hide(); return; } // No diary read until the first possible reminder.
      const status = careStatus(plan, await diaryDates());
      if (current !== version) return;
      if (!status.due) { hide(); return; }
      const contact = firstContact(plan), link = callLink(contact.phone, contact.label);
      const markup = `<section class="care-due" aria-label="Private care plan reminder">
        <p class="eyebrow">Private / My care plan</p><h2>Time for a check-in?</h2>
        <p>No private check-in was saved for ${days(status.missed)} in a row before today. Your first choice: <strong>${esc(contact.label)}</strong>. ${contact.detail}</p>
        <div class="actions">${link}<button type="button" class="btn" data-care-settings>Open care plan</button></div>
        <p class="caption">${link ? dialHelp : 'You can add a number in your plan.'} No one has been notified.</p></section>`;
      // Returning from the dialler must not replace the currently focused link.
      if (markup !== lastMarkup) { host.innerHTML = markup; lastMarkup = markup; }
      host.hidden = false;
    } catch { if (current === version) hide(); } // Unavailable storage is not a missed day.
  }
  hide();
  host.addEventListener('click', e => {
    if (e.target.closest('[data-care-settings]')) goSettings();
  }, options);
  const checkWhenVisible = () => { if (!document.hidden) void check(); };
  window.addEventListener('pageshow', checkWhenVisible, options);
  document.addEventListener('visibilitychange', checkWhenVisible, options);
  window.addEventListener('focus', checkWhenVisible, options);
  void check();
  return () => { ++version; events.abort(); hide(); };
}

const button = (action, text, primary = false) => `<button type="button" class="btn${primary ? ' primary' : ''}" data-care="${action}">${text}</button>`;
const textField = (p, key, label, type = 'text') => `<label class="formlabel" for="care-${key}">${label}</label>
  <input id="care-${key}" name="${key}" type="${type}" maxlength="${limits[key]}" value="${esc(p[key])}">`;
const noteField = (p, key, label) => `<label class="formlabel" for="care-${key}">${label}</label>
  <textarea id="care-${key}" name="${key}" rows="3" maxlength="${limits[key]}">${esc(p[key])}</textarea>`;
const privateNote = `<p class="small care-privacy">Only on this browser, not the family link. Anyone using it unlocked can read the plan.</p>`;
const header = (title, intro) => `<header class="page-top"><p class="eyebrow">Private / Sarah’s device</p>
  <h1 tabindex="-1">${title}</h1><p class="lead">${intro}</p></header>`;
const emergencyIntro = 'In Australia, call Triple Zero (000) for a life-threatening or time-critical emergency. Missing a check-in is not an emergency signal.';

function overview(p) {
  const contact = firstContact(p), firstLink = callLink(contact.phone, contact.label);
  const doctorLink = callLink(p.doctorPhone, 'Call doctor or practice');
  return header('My care plan.', 'Your preferences for a missed check-in.') +
    `<section class="box care-schedule"><p class="eyebrow">My check-in schedule</p>
      <h2>${p.schedule === 'daily' ? 'Daily check-ins' : 'As needed'}</h2>
      <p>${p.schedule === 'daily'
        ? `Reminder after ${days(p.threshold)} without a saved check-in, excluding today.${p.startDay ? ` From ${prettyDay(p.startDay)}.` : ''}`
        : 'Check in whenever you like. No missed days.'}</p>
      <p class="small">Checked on this device when you open the station. No automatic calls.</p>
      ${button('edit', 'Edit care plan', true)}</section>
    <section class="box"><p class="eyebrow">My first follow-up</p><h2>${esc(contact.label)}</h2>
      <p>${contact.detail}</p>
      ${firstLink ? `<p>${esc(contact.phone)}</p>${firstLink}<p class="caption">${dialHelp}</p>` : '<p class="small">No number saved. You can add one in Edit care plan.</p>'}
      ${p.doctorNote || doctorLink ? `<div class="care-separate"><h3>My doctor or practice</h3>
        ${p.doctorNote ? `<p class="care-words">${esc(p.doctorNote)}</p>` : ''}
        ${doctorLink ? `<p>${esc(p.doctorPhone)}</p>${doctorLink}` : ''}</div>` : ''}
    </section>
    <details class="box care-emergency"><summary>Emergency information</summary><p>${emergencyIntro}</p>
      <a class="btn" href="tel:000">Call 000 · emergency only</a>
      ${p.emergencyName || p.emergencyPhone || p.emergencyNote ? `<div class="care-separate"><h3>${esc(p.emergencyName || 'My emergency contact or notes')}</h3>
        ${p.emergencyPhone ? `<p>${esc(p.emergencyPhone)}</p>${callLink(p.emergencyPhone, 'Call emergency contact')}` : ''}
        ${p.emergencyNote ? `<p class="care-words">${esc(p.emergencyNote)}</p>` : ''}</div>` : ''}
    </details>
    <div class="care-footer">${button('guide', 'Replay first-use guide')}${privateNote}</div>`;
}

function editor(p) {
  const daily = p.schedule === 'daily', trusted = p.first === 'trusted';
  return header('Edit care plan.', 'Choose what works for you. All phone numbers and notes are optional.') +
    `<form autocomplete="off" novalidate>
      <section class="box"><h2>Check-in schedule</h2>
        <label class="formlabel" for="care-schedule">How often?</label>
        <select id="care-schedule" name="schedule"><option value="as-needed"${daily ? '' : ' selected'}>As needed</option><option value="daily"${daily ? ' selected' : ''}>Daily</option></select>
        <p data-as-needed class="caption"${daily ? ' hidden' : ''}>No missed days or reminders.</p>
        <div data-daily${daily ? '' : ' hidden'}><label class="formlabel" for="care-threshold">Remind me after this many missed days</label>
          <input id="care-threshold" name="threshold" type="number" min="1" max="365" step="1" inputmode="numeric" value="${p.threshold}" aria-describedby="care-count">
          <p class="caption" id="care-count">Each day counts after it ends. Any saved check-in resets the count, shared or not.</p></div>
      </section>
      <section class="box"><h2>First follow-up</h2>
        <label class="formlabel" for="care-first">Who would you like to call first?</label>
        <select id="care-first" name="first"><option value="sarah"${trusted ? '' : ' selected'}>Call Sarah (carer on this device)</option><option value="trusted"${trusted ? ' selected' : ''}>Call a trusted contact</option></select>
        ${textField(p, 'sarahPhone', 'Sarah’s phone number', 'tel')}
        ${textField(p, 'trustedName', 'Trusted contact’s name')}
        ${textField(p, 'trustedPhone', 'Trusted contact’s phone number', 'tel')}
        <p class="caption">Only a tap opens the dialler. Saving a number does not contact anyone.</p>
      </section>
      <details class="box"><summary>Doctor or practice <span>(optional)</span></summary>
        ${textField(p, 'doctorPhone', 'Doctor or practice phone number', 'tel')}
        ${noteField(p, 'doctorNote', 'When would you like to contact your doctor?')}
      </details>
      <details class="box care-emergency"><summary>Emergency information <span>(optional)</span></summary><p>${emergencyIntro}</p>
        ${textField(p, 'emergencyName', 'Emergency contact’s name')}
        ${textField(p, 'emergencyPhone', 'Emergency contact’s phone number', 'tel')}
        ${noteField(p, 'emergencyNote', 'What would you like someone helping you to know?')}
      </details>
      <p id="care-error" class="feedback" role="alert"></p>
      <div class="actions"><button type="submit" class="btn primary">Save care plan</button>${button('cancel', 'Cancel')}</div>
      <p data-care-status role="status"></p>${privateNote}
    </form>`;
}

export function mountCare(root, {notify, showGuide}) {
  const view = document.createElement('div'), events = new AbortController(), options = {signal: events.signal};
  view.className = 'care-view measure'; root.replaceChildren(view);
  let plan, live = true, saving = false;
  const focus = s => view.querySelector(s)?.focus();
  const show = (moveFocus = false) => {
    view.innerHTML = overview(plan);
    if (moveFocus) focus('[data-care="edit"]');
  };
  async function load(retry = false) {
    view.innerHTML = header('My care plan.', 'A private plan on Sarah’s device.') + '<p role="status">Opening your plan…</p>';
    try {
      const stored = await get('settings', PLAN_KEY);
      if (live) { plan = readPlan(stored); show(retry); }
    } catch {
      if (!live) return;
      view.innerHTML = header('My care plan.', 'A private plan on Sarah’s device.') +
        `<p class="feedback" role="alert">Your plan couldn’t be opened. Check that browser storage is available and try again.</p>
        <div class="actions">${button('retry', 'Try again')}${button('guide', 'Replay first-use guide')}</div>`;
      if (retry) focus('[data-care="retry"]');
    }
  }
  view.addEventListener('click', e => {
    const target = e.target.closest('[data-care]');
    if (!target || saving) return;
    switch (target.dataset.care) {
      case 'edit': view.innerHTML = editor(plan); focus('h1'); break;
      case 'cancel': show(true); break;
      case 'guide': showGuide(); break;
      case 'retry': void load(true); break;
    }
  }, options);
  view.addEventListener('change', e => {
    if (e.target.name !== 'schedule') return;
    const daily = e.target.value === 'daily';
    view.querySelector('[data-daily]').hidden = !daily;
    view.querySelector('[data-as-needed]').hidden = daily;
  }, options);
  function clearFieldError(form) {
    const invalid = form.querySelector('[aria-invalid]');
    if (!invalid) return;
    form.querySelector('#care-field-error')?.remove();
    invalid.removeAttribute('aria-invalid');
    if (invalid.name === 'threshold') invalid.setAttribute('aria-describedby', 'care-count');
    else invalid.removeAttribute('aria-describedby');
  }
  view.addEventListener('input', e => {
    if (e.target.hasAttribute('aria-invalid')) clearFieldError(e.target.form);
  }, options);
  view.addEventListener('submit', async e => {
    e.preventDefault();
    if (saving) return;
    const form = e.target, error = form.querySelector('#care-error'), status = form.querySelector('[data-care-status]');
    error.textContent = '';
    clearFieldError(form);
    const result = preparePlan(plan, Object.fromEntries(new FormData(form)));
    if (result.error) {
      const input = form.elements.namedItem(result.field), details = input.closest('details');
      if (details) details.open = true;
      const hint = document.createElement('p');
      hint.id = 'care-field-error'; hint.className = 'feedback'; hint.textContent = result.error;
      input.after(hint); input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', hint.id); input.focus(); return;
    }
    saving = true;
    for (const control of form.elements) control.disabled = true;
    status.textContent = 'Saving on this device…';
    try {
      await put('settings', PLAN_KEY, result.plan);
      if (live) { plan = result.plan; show(true); notify('Care plan saved on this device.'); }
    } catch {
      if (!live) return;
      for (const control of form.elements) control.disabled = false;
      status.textContent = ''; error.textContent = 'Could not save your plan. Your edits are still here. Check browser storage and try again.';
      focus('[type="submit"]');
    } finally { saving = false; }
  }, options);
  void load();
  return () => { live = false; events.abort(); view.remove(); };
}

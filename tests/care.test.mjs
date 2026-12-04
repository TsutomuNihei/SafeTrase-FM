import assert from 'node:assert/strict';
import test from 'node:test';
import {careStatus, dialNumber, preparePlan} from '../public/care.js';

const start = '2026-03-01';
const input = {schedule: 'daily', threshold: '3', first: 'sarah'};
const daily = preparePlan(null, input, start).plan;
const status = (entries, today, plan = daily) => careStatus(plan, entries, today);
const noMisses = {due: false, missed: 0};

test('no plan, as needed, and missing or invalid opt-in dates never flag missed days', () => {
  for (const plan of [null, {}, {...daily, schedule: 'as-needed'}, {...daily, startDay: ''},
    {...daily, startDay: '2026-02-31'}, {...daily, startDay: '2027-01-01'}]) {
    assert.deepEqual(status([], '2026-11-15', plan), noMisses);
  }
});

test('the first opt-in day counts only after it ends; default threshold is three', () => {
  const plan = {schedule: 'daily', startDay: start};
  assert.deepEqual(status([], '2026-03-01', plan), noMisses);
  assert.deepEqual(status([], '2026-03-03', plan), {due: false, missed: 2});
  assert.deepEqual(status([], '2026-03-04', plan), {due: true, missed: 3});
});

test('uses the most recent private save, including unshared legacy entries and blank check-ins', () => {
  const entries = [{day: '2026-03-03'}, {day: start, shared: true}, {day: '2026-03-03', shared: false}];
  assert.deepEqual(status(entries, '2026-03-04'), noMisses);
  assert.deepEqual(status(entries, '2026-03-06'), {due: false, missed: 2});
  assert.deepEqual(status(entries, '2026-03-07'), {due: true, missed: 3});
  assert.deepEqual(status([...entries, {day: '2026-03-07'}], '2026-03-07'), noMisses);
  assert.deepEqual(status([{savedAt: '2026-03-07'}], '2026-03-07'), noMisses);
});

test('future, malformed and pre-enrolment entries do not shorten the waiting period', () => {
  const rows = [null, {}, {day: '2026-02-28'}, {day: '2026-03-05'}, {day: '2026-02-31'},
    {savedAt: 'yesterday'}, {savedAt: '2026-02-31T12:30:00Z'}];
  assert.deepEqual(status(rows, '2026-03-04'), {due: true, missed: 3});
  assert.deepEqual(status([{savedAt: 'broken timestamp', day: '2026-03-04'}], '2026-03-04'), noMisses);
});

test('threshold edits apply to the existing gap; switching off and on restarts counting', () => {
  const later = '2026-03-05', gap = {due: true, missed: 4};
  const update = (schedule, threshold, old) => preparePlan(old, {...input, schedule, threshold}, later).plan;
  assert.deepEqual(status([], later), gap);
  const increased = update('daily', 7, daily);
  assert.equal(increased.startDay, start);
  assert.deepEqual(status([], later, increased), {due: false, missed: 4});
  assert.deepEqual(status([], later, update('daily', 1, increased)), gap);
  const off = update('as-needed', 3, daily);
  assert.equal(off.startDay, '');
  assert.deepEqual(status([], later, off), noMisses);
  const on = update('daily', 3, off);
  assert.equal(on.startDay, later);
  assert.deepEqual(status([], later, on), noMisses);
});

test('uses civil dates across leap days, calendar years, and DST boundaries', () => {
  for (const [from, to] of [['2024-02-28', '2024-03-02'], ['2026-12-30', '2027-01-02'],
    ['2026-10-03', '2026-10-06'], ['2026-04-04', '2026-04-07']]) {
    assert.deepEqual(status([], to, {...daily, startDay: from}), {due: true, missed: 3});
  }
});

test('timestamp-only entries and overnight drafts use the local save date, not the UTC date', () => {
  const original = process.env.TZ;
  try {
    // Sydney has a short day on 4 October. This instant is shortly after
    // midnight on the 5th there, but it is still the 4th in Los Angeles.
    const savedAt = '2026-10-04T13:15:00Z', today = '2026-10-05';
    process.env.TZ = 'Australia/Sydney';
    assert.deepEqual(status([{savedAt}], today), noMisses);
    assert.deepEqual(status([{day: start, savedAt}], today), noMisses);
    assert.deepEqual(status([{savedAt: '2026-09-30T14:15:00Z'}], today), {due: true, missed: 3});
    process.env.TZ = 'America/Los_Angeles';
    assert.deepEqual(status([{savedAt}], '2026-10-06'), {due: false, missed: 1});
    // A day-only legacy key is fixed, independent of timezone.
    assert.deepEqual(status([{day: '2026-10-05'}], '2026-10-06'), noMisses);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('only plain phone numbers become dial links; emergency short codes are separate', () => {
  for (const [input, expected] of [[' (02) 1234 5678 ', '0212345678'], ['+61 400-123-456', '+61400123456'],
    ['13 12 34', '131234']]) assert.equal(dialNumber(input), expected);
  for (const value of ['', undefined, '---', '000', '112', 'javascript:123456', '0412123456;ext=4',
    '0412123456,000', '*21*0400123456#', '+61+400123456', '1234567890123456']) assert.equal(dialNumber(value), '');
});

test('plan validation accepts optional blank details and pinpoints the invalid field', () => {
  const newPlan = preparePlan(null, {...input, first: 'trusted', trustedName: '  Mum  ', doctorNote: '  My words.  '}, start).plan;
  assert.equal(newPlan.trustedName, 'Mum');
  assert.equal(newPlan.doctorNote, 'My words.');
  assert.equal(newPlan.trustedPhone, '');
  for (const threshold of ['', 'a few', '1.5', -1, 0, 366]) {
    assert.equal(preparePlan(daily, {...input, threshold}).field, 'threshold');
  }
  for (const [field, value] of [['schedule', 'weekly'], ['first', 'doctor'], ['trustedPhone', '000'],
    ['doctorPhone', '#123456'], ['emergencyPhone', 'not a number'], ['doctorNote', 'a'.repeat(501)]]) {
    assert.equal(preparePlan(daily, {...input, [field]: value}).field, field);
  }
});

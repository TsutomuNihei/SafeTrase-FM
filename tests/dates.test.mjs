import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, doctorText, isDayKey, prettyDay } from '../public/data.js';
import { deliveryDays } from '../public/family.js';

test('calendar keys display day/month/year without interpreting them as local instants', () => {
  for (const [key, display] of [
    ['2026-03-04', '04/03/2026'], ['2000-02-29', '29/02/2000'],
    ['0001-01-01', '01/01/0001'], ['2011-12-30', '30/12/2011'],
  ]) {
    assert.ok(isDayKey(key));
    assert.equal(prettyDay(key), display);
  }
  for (const bad of [null, '', '0000-01-01', '1900-02-29', '2025-02-29', '2026-04-31', '2026-1-01', '2026-03-04T12:00:00Z']) {
    assert.equal(isDayKey(bad), false);
    assert.equal(prettyDay(bad), 'Date unavailable');
  }
});

test('delivery picker offers today through day 30 with ISO values and readable labels', () => {
  // Late local times catch accidental UTC conversion and 24-hour arithmetic over DST.
  for (const [start, tomorrow, last] of [
    ['2024-02-28', '2024-02-29', '2024-03-29'], ['2025-02-28', '2025-03-01', '2025-03-30'],
    ['2026-12-31', '2027-01-01', '2027-01-30'], ['2026-03-07', '2026-03-08', '2026-04-06'],
    ['2026-10-31', '2026-11-01', '2026-11-30'],
  ]) {
    const now = new Date(`${start}T23:59:58`), days = deliveryDays(now);
    assert.equal(dayKey(now), start);
    assert.equal(days.length, 31);
    assert.deepEqual(days.slice(0, 2), [
      {value: start, label: `Today · ${prettyDay(start)}`},
      {value: tomorrow, label: `Tomorrow · ${prettyDay(tomorrow)}`},
    ]);
    assert.equal(days.at(-1).value, last);
    for (let i = 1; i < days.length; i++) {
      assert.equal(Date.parse(days[i].value) - Date.parse(days[i - 1].value), 86400000);
      if (i > 1) assert.equal(days[i].label, prettyDay(days[i].value));
    }
  }
});

test('existing diary records export their original calendar day in the reviewed text', () => {
  const entry = { day: '2024-02-29', savedAt: '2024-03-01T04:30:00Z', mood: 'Tired', note: 'Ask about breakfast.' };
  const text = doctorText(entry);
  assert.equal(text.split('\n')[1], '29/02/2024');
  assert.ok(text.includes(entry.note));
  assert.ok(!text.includes(entry.day));
  assert.equal(entry.day, '2024-02-29');
});

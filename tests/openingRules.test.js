import test from 'node:test';
import assert from 'node:assert/strict';

import { RULE_MODES, isOpenNow } from '../src/lib/openingRules.js';

const TZ = 'Asia/Jerusalem';

test('always mode is always open', () => {
  const rule = { mode: RULE_MODES.ALWAYS };
  assert.equal(isOpenNow(rule, new Date('2026-01-01T00:00:00.000Z'), TZ), true);
  assert.equal(isOpenNow(rule, new Date('2026-01-01T12:34:00.000Z'), TZ), true);
});

test('weekdays mode opens only on configured weekdays', () => {
  const rule = { mode: RULE_MODES.WEEKDAYS, weekdays: [0, 2, 4] };

  // Sunday 10:00 in Israel (UTC+2 on this date).
  assert.equal(isOpenNow(rule, new Date('2026-01-04T08:00:00.000Z'), TZ), true);

  // Monday 10:00 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-05T08:00:00.000Z'), TZ), false);
});

test('hours mode supports daily fixed hours', () => {
  const rule = { mode: RULE_MODES.HOURS, start: '09:00', end: '17:00' };

  // 11:30 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-08T09:30:00.000Z'), TZ), true);

  // 18:01 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-08T16:01:00.000Z'), TZ), false);
});

test('weekdays+hours handles non-overnight ranges', () => {
  const rule = {
    mode: RULE_MODES.WEEKDAYS_HOURS,
    weekdays: [0, 1, 2, 3, 4],
    start: '08:00',
    end: '20:00'
  };

  // Tuesday 14:00 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-06T12:00:00.000Z'), TZ), true);

  // Friday 14:00 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-09T12:00:00.000Z'), TZ), false);
});

test('weekdays+hours handles overnight ranges', () => {
  const rule = {
    mode: RULE_MODES.WEEKDAYS_HOURS,
    weekdays: [1],
    start: '20:00',
    end: '06:00'
  };

  // Monday 22:00 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-05T20:00:00.000Z'), TZ), true);

  // Tuesday 02:00 in Israel (carry-over from Monday).
  assert.equal(isOpenNow(rule, new Date('2026-01-06T00:00:00.000Z'), TZ), true);

  // Tuesday 10:00 in Israel.
  assert.equal(isOpenNow(rule, new Date('2026-01-06T08:00:00.000Z'), TZ), false);
});

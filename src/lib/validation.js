import { RULE_MODES } from './openingRules.js';

export const CATEGORIES = Object.freeze({
  public_building: 'מבנה ציבור',
  private_business: 'עסק פרטי',
  private_home: 'בית פרטי',
  migunit: 'מיגונית',
  other: 'אחר'
});

const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

function isValidTime(value) {
  if (typeof value !== 'string') return false;
  const match = value.match(TIME_PATTERN);
  if (!match) return false;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return Number.isInteger(hours)
    && Number.isInteger(minutes)
    && hours >= 0
    && hours <= 23
    && minutes >= 0
    && minutes <= 59;
}

function normalizeWeekdays(weekdays) {
  if (!Array.isArray(weekdays)) return [];
  return [...new Set(weekdays.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value >= 0 && value <= 6))];
}

export function validateSpacePayload(payload) {
  const errors = [];

  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  if (!name) errors.push('שם המקום הוא שדה חובה');

  const latitude = Number(payload?.latitude);
  const longitude = Number(payload?.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.push('קו רוחב לא תקין');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.push('קו אורך לא תקין');
  }

  const category = payload?.category;
  if (!Object.prototype.hasOwnProperty.call(CATEGORIES, category)) {
    errors.push('קטגוריה לא תקינה');
  }

  const description = typeof payload?.description === 'string' ? payload.description.trim() : '';
  if (!description) {
    errors.push('תיאור קצר הוא שדה חובה');
  }

  const openingRule = payload?.openingRule;
  if (!openingRule || typeof openingRule !== 'object') {
    errors.push('חוק פתיחה לא הוגדר');
  }

  const mode = openingRule?.mode;
  const validModes = new Set(Object.values(RULE_MODES));
  if (!validModes.has(mode)) {
    errors.push('סוג חוק פתיחה לא תקין');
  }

  const normalizedRule = { mode };

  if (mode === RULE_MODES.WEEKDAYS || mode === RULE_MODES.WEEKDAYS_HOURS) {
    const weekdays = normalizeWeekdays(openingRule?.weekdays);
    if (!weekdays.length) {
      errors.push('יש לבחור לפחות יום אחד');
    }
    normalizedRule.weekdays = weekdays;
  }

  if (mode === RULE_MODES.HOURS || mode === RULE_MODES.WEEKDAYS_HOURS) {
    const start = openingRule?.start;
    const end = openingRule?.end;

    if (!isValidTime(start)) {
      errors.push('שעת התחלה לא תקינה (HH:MM)');
    }
    if (!isValidTime(end)) {
      errors.push('שעת סיום לא תקינה (HH:MM)');
    }

    normalizedRule.start = start;
    normalizedRule.end = end;
  }

  if (mode === RULE_MODES.PER_DAY_HOURS) {
    const rawDays = Array.isArray(openingRule?.days) ? openingRule.days : [];
    const seenWeekdays = new Set();
    const normalizedDays = [];

    for (const day of rawDays) {
      const weekday = Number(day?.weekday);
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) continue;
      if (seenWeekdays.has(weekday)) continue;
      if (!isValidTime(day?.start)) {
        errors.push(`שעת התחלה לא תקינה ביום ${weekday}`);
        continue;
      }
      if (!isValidTime(day?.end)) {
        errors.push(`שעת סיום לא תקינה ביום ${weekday}`);
        continue;
      }
      seenWeekdays.add(weekday);
      normalizedDays.push({ weekday, start: day.start, end: day.end });
    }

    if (!normalizedDays.length) {
      errors.push('יש לבחור לפחות יום אחד');
    }

    normalizedRule.days = normalizedDays.sort((a, b) => a.weekday - b.weekday);
  }

  return {
    ok: errors.length === 0,
    errors,
    value: {
      name,
      latitude,
      longitude,
      category,
      description,
      openingRule: normalizedRule
    }
  };
}

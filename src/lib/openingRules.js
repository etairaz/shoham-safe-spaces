export const RULE_MODES = Object.freeze({
  ALWAYS: 'always',
  WEEKDAYS: 'weekdays',
  HOURS: 'hours',
  WEEKDAYS_HOURS: 'weekdays_hours',
  PER_DAY_HOURS: 'per_day_hours'
});

const WEEKDAY_SHORT_TO_INDEX = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
});

export const WEEKDAY_LABELS_HE = Object.freeze({
  0: 'יום א׳',
  1: 'יום ב׳',
  2: 'יום ג׳',
  3: 'יום ד׳',
  4: 'יום ה׳',
  5: 'יום ו׳',
  6: 'שבת'
});

function toMinutes(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

function isWithinHours(currentMinutes, startMinutes, endMinutes) {
  if (startMinutes === endMinutes) {
    // If admin sets identical boundaries, treat as all-day availability.
    return true;
  }

  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }

  // Overnight range (example: 20:00-06:00).
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

function getLocalTimeParts(date = new Date(), timeZone = 'Asia/Jerusalem') {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);

  const weekdayShort = parts.find((part) => part.type === 'weekday')?.value;
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);

  const weekday = WEEKDAY_SHORT_TO_INDEX[weekdayShort];
  if (weekday === undefined || Number.isNaN(hour) || Number.isNaN(minute)) {
    throw new Error('Failed to compute local time parts for opening-rule evaluation');
  }

  return {
    weekday,
    minutes: hour * 60 + minute
  };
}

function normalizeWeekdays(weekdays) {
  if (!Array.isArray(weekdays)) return [];
  return [...new Set(weekdays.filter((value) => Number.isInteger(value) && value >= 0 && value <= 6))];
}

export function isOpenForLocalParts(rule, weekday, minutes) {
  if (!rule || typeof rule !== 'object') return false;
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return false;
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) return false;

  const mode = rule.mode;

  if (mode === RULE_MODES.ALWAYS) {
    return true;
  }

  if (mode === RULE_MODES.WEEKDAYS) {
    const weekdays = normalizeWeekdays(rule.weekdays);
    return weekdays.includes(weekday);
  }

  if (mode === RULE_MODES.HOURS) {
    const startMinutes = toMinutes(rule.start);
    const endMinutes = toMinutes(rule.end);
    if (startMinutes === null || endMinutes === null) return false;
    return isWithinHours(minutes, startMinutes, endMinutes);
  }

  if (mode === RULE_MODES.WEEKDAYS_HOURS) {
    const weekdays = normalizeWeekdays(rule.weekdays);
    const startMinutes = toMinutes(rule.start);
    const endMinutes = toMinutes(rule.end);

    if (!weekdays.length || startMinutes === null || endMinutes === null) {
      return false;
    }

    if (startMinutes === endMinutes) {
      return weekdays.includes(weekday);
    }

    if (startMinutes < endMinutes) {
      return weekdays.includes(weekday) && minutes >= startMinutes && minutes < endMinutes;
    }

    const previousWeekday = (weekday + 6) % 7;
    const openAsStartDay = weekdays.includes(weekday) && minutes >= startMinutes;
    const openAsCarryOver = weekdays.includes(previousWeekday) && minutes < endMinutes;
    return openAsStartDay || openAsCarryOver;
  }

  if (mode === RULE_MODES.PER_DAY_HOURS) {
    if (!Array.isArray(rule.days)) return false;
    const dayEntry = rule.days.find((d) => d.weekday === weekday);
    if (!dayEntry) return false;
    const startMinutes = toMinutes(dayEntry.start);
    const endMinutes = toMinutes(dayEntry.end);
    if (startMinutes === null || endMinutes === null) return false;
    return isWithinHours(minutes, startMinutes, endMinutes);
  }

  return false;
}

export function isOpenNow(rule, date = new Date(), timeZone = 'Asia/Jerusalem') {
  const { weekday, minutes } = getLocalTimeParts(date, timeZone);
  return isOpenForLocalParts(rule, weekday, minutes);
}

export function openingRuleToHebrew(rule) {
  if (!rule || typeof rule !== 'object') return 'לא הוגדר';

  if (rule.mode === RULE_MODES.ALWAYS) {
    return 'פתוח 24/7';
  }

  if (rule.mode === RULE_MODES.WEEKDAYS) {
    const labels = normalizeWeekdays(rule.weekdays).map((day) => WEEKDAY_LABELS_HE[day]);
    return labels.length ? `פתוח בימים: ${labels.join(', ')}` : 'ימים לא הוגדרו';
  }

  if (rule.mode === RULE_MODES.HOURS) {
    return `פתוח כל יום בין ${rule.start ?? '--:--'} ל-${rule.end ?? '--:--'}`;
  }

  if (rule.mode === RULE_MODES.WEEKDAYS_HOURS) {
    const labels = normalizeWeekdays(rule.weekdays).map((day) => WEEKDAY_LABELS_HE[day]);
    return labels.length
      ? `פתוח ב-${labels.join(', ')} בין ${rule.start ?? '--:--'} ל-${rule.end ?? '--:--'}`
      : 'ימים לא הוגדרו';
  }

  if (rule.mode === RULE_MODES.PER_DAY_HOURS) {
    if (!Array.isArray(rule.days) || !rule.days.length) return 'ימים לא הוגדרו';
    const parts = rule.days
      .slice()
      .sort((a, b) => a.weekday - b.weekday)
      .map((d) => `${WEEKDAY_LABELS_HE[d.weekday]} ${d.start ?? '--:--'}–${d.end ?? '--:--'}`);
    return parts.join(', ');
  }

  return 'כלל פתיחה לא מוכר';
}

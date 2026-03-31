import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import { isOpenForLocalParts, isOpenNow, openingRuleToHebrew } from './lib/openingRules.js';
import { createSpace, listSpaces, removeSpace, setSpaceHidden, updateSpace } from './lib/store.js';
import { CATEGORIES, validateSpacePayload } from './lib/validation.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_CREDENTIALS = process.env.ADMIN_CREDENTIALS || '';
const TIME_ZONE = 'Asia/Jerusalem';
const WEEKDAY_SHORT_TO_INDEX = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
});

const WEEKDAY_LABELS_HE_FULL = Object.freeze({
  0: 'יום ראשון',
  1: 'יום שני',
  2: 'יום שלישי',
  3: 'יום רביעי',
  4: 'יום חמישי',
  5: 'יום שישי',
  6: 'שבת'
});

function parseTimeToMinutes(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

function parseWeekday(value) {
  const weekday = Number(value);
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
  return weekday;
}

function minutesToTimeString(totalMinutes) {
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function getLocalTimeParts(date = new Date(), timeZone = TIME_ZONE) {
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
    throw new Error('Failed to compute server-local time parts for public evaluation');
  }

  return {
    weekday,
    minutes: hour * 60 + minute
  };
}

function unauthorized(res) {
  res.set('WWW-Authenticate', 'Basic realm="Shoham Safe Spaces Admin"');
  return res.status(401).json({ error: 'גישה למנהלים בלבד' });
}

function parseAdminCredentials() {
  const parsedCredentials = ADMIN_CREDENTIALS.split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const separatorIndex = pair.indexOf(':');
      if (separatorIndex <= 0) return null;

      const user = pair.slice(0, separatorIndex).trim();
      const password = pair.slice(separatorIndex + 1).trim();
      if (!user || !password) return null;
      return { user, password };
    })
    .filter(Boolean);

  if (parsedCredentials.length === 0) {
    throw new Error('ADMIN_CREDENTIALS must contain at least one user:password pair');
  }

  return parsedCredentials;
}

const ALLOWED_ADMIN_CREDENTIALS = parseAdminCredentials();

function requireAdmin(req, res, next) {
  const auth = req.get('authorization');
  if (!auth || !auth.startsWith('Basic ')) {
    return unauthorized(res);
  }

  const encoded = auth.slice('Basic '.length);

  let decoded;
  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return unauthorized(res);
  }

  const separatorIndex = decoded.indexOf(':');
  if (separatorIndex < 0) {
    return unauthorized(res);
  }

  const user = decoded.slice(0, separatorIndex);
  const password = decoded.slice(separatorIndex + 1);

  const hasMatch = ALLOWED_ADMIN_CREDENTIALS.some((credential) => (
    credential.user === user && credential.password === password
  ));

  if (!hasMatch) {
    return unauthorized(res);
  }

  return next();
}

function toPublicSpace(space) {
  return {
    id: space.id,
    name: space.name,
    latitude: space.latitude,
    longitude: space.longitude,
    category: space.category,
    categoryLabel: CATEGORIES[space.category] || 'אחר',
    description: space.description,
    openingSummary: openingRuleToHebrew(space.openingRule)
  };
}

function toAdminSpace(space) {
  return {
    ...space,
    hidden: Boolean(space.hidden),
    categoryLabel: CATEGORIES[space.category] || 'אחר',
    openingSummary: openingRuleToHebrew(space.openingRule),
    isOpenNow: isOpenNow(space.openingRule, new Date(), TIME_ZONE)
  };
}

app.use(express.json({ limit: '200kb' }));
app.use(express.static(publicDir, {
  extensions: ['html']
}));

app.get('/api/public/spaces', async (req, res, next) => {
  try {
    const now = new Date();
    const spaces = await listSpaces();
    const hasPreview = req.query.weekday !== undefined || req.query.time !== undefined;
    let evaluationWeekday;
    let evaluationMinutes;
    let evaluationMode = 'now';

    if (hasPreview) {
      const parsedWeekday = parseWeekday(req.query.weekday);
      const parsedMinutes = parseTimeToMinutes(req.query.time);

      if (parsedWeekday === null || parsedMinutes === null) {
        return res.status(400).json({
          error: 'בחירת יום/שעה לא תקינה. weekday בין 0-6 ו-time בפורמט HH:MM'
        });
      }

      evaluationWeekday = parsedWeekday;
      evaluationMinutes = parsedMinutes;
      evaluationMode = 'preview';
    } else {
      const localParts = getLocalTimeParts(now, TIME_ZONE);
      evaluationWeekday = localParts.weekday;
      evaluationMinutes = localParts.minutes;
    }

    const openSpaces = spaces
      .filter((space) => !space.hidden && isOpenForLocalParts(space.openingRule, evaluationWeekday, evaluationMinutes))
      .map(toPublicSpace);

    res.json({
      generatedAt: now.toISOString(),
      timeZone: TIME_ZONE,
      evaluation: {
        mode: evaluationMode,
        weekday: evaluationWeekday,
        weekdayLabel: WEEKDAY_LABELS_HE_FULL[evaluationWeekday],
        time: minutesToTimeString(evaluationMinutes)
      },
      count: openSpaces.length,
      spaces: openSpaces
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/session', requireAdmin, (req, res) => {
  res.json({ ok: true });
});

app.get('/api/admin/spaces', requireAdmin, async (req, res, next) => {
  try {
    const spaces = await listSpaces();
    res.json({
      count: spaces.length,
      spaces: spaces.map(toAdminSpace)
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/spaces', requireAdmin, async (req, res, next) => {
  try {
    const validation = validateSpacePayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ errors: validation.errors });
    }

    const created = await createSpace(validation.value);
    return res.status(201).json({ space: toAdminSpace(created) });
  } catch (error) {
    return next(error);
  }
});

app.put('/api/admin/spaces/:id', requireAdmin, async (req, res, next) => {
  try {
    const validation = validateSpacePayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ errors: validation.errors });
    }

    const updated = await updateSpace(req.params.id, validation.value);
    if (!updated) {
      return res.status(404).json({ error: 'המיקום לא נמצא' });
    }

    return res.json({ space: toAdminSpace(updated) });
  } catch (error) {
    return next(error);
  }
});

app.patch('/api/admin/spaces/:id/hidden', requireAdmin, async (req, res, next) => {
  try {
    const hidden = req.body?.hidden;
    if (typeof hidden !== 'boolean') {
      return res.status(400).json({ error: 'hidden חייב להיות ערך בוליאני' });
    }

    const updated = await setSpaceHidden(req.params.id, hidden);
    if (!updated) {
      return res.status(404).json({ error: 'המיקום לא נמצא' });
    }

    return res.json({ space: toAdminSpace(updated) });
  } catch (error) {
    return next(error);
  }
});

app.delete('/api/admin/spaces/:id', requireAdmin, async (req, res, next) => {
  try {
    const removed = await removeSpace(req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'המיקום לא נמצא' });
    }

    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(publicDir, 'admin.html'));
});

app.use((err, req, res, next) => {
  // eslint-disable-next-line no-console
  console.error(err);
  res.status(500).json({ error: 'שגיאת שרת פנימית' });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Shoham safe spaces server listening on http://localhost:${PORT}`);
});

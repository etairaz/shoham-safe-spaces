import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import { isOpenNow, openingRuleToHebrew } from './lib/openingRules.js';
import { createSpace, listSpaces, removeSpace, updateSpace } from './lib/store.js';
import { CATEGORIES, validateSpacePayload } from './lib/validation.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'asdfasdf234234sdf';
const TIME_ZONE = 'Asia/Jerusalem';

function unauthorized(res) {
  res.set('WWW-Authenticate', 'Basic realm="Shoham Safe Spaces Admin"');
  return res.status(401).json({ error: 'גישה למנהלים בלבד' });
}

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

  if (user !== ADMIN_USER || password !== ADMIN_PASSWORD) {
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

    const openSpaces = spaces
      .filter((space) => isOpenNow(space.openingRule, now, TIME_ZONE))
      .map(toPublicSpace);

    res.json({
      generatedAt: now.toISOString(),
      timeZone: TIME_ZONE,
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

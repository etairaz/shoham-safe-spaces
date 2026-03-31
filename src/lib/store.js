import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const dataPath = path.join(process.cwd(), 'data', 'spaces.json');
const auditLogPath = path.join(process.cwd(), 'data', 'spaces.audit.log');

async function ensureDataFile() {
  await fs.mkdir(path.dirname(dataPath), { recursive: true });
  try {
    await fs.access(dataPath);
  } catch {
    await fs.writeFile(dataPath, '[]\n', 'utf8');
  }
}

async function appendAuditLog(entry) {
  await fs.mkdir(path.dirname(auditLogPath), { recursive: true });
  const line = `${JSON.stringify(entry)}\n`;
  await fs.appendFile(auditLogPath, line, 'utf8');
}

async function readAll() {
  await ensureDataFile();
  const raw = await fs.readFile(dataPath, 'utf8');

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Failed to parse data/spaces.json');
  }

  if (!Array.isArray(parsed)) {
    throw new Error('data/spaces.json must contain a JSON array');
  }

  return parsed;
}

async function writeAll(spaces) {
  await ensureDataFile();
  const payload = `${JSON.stringify(spaces, null, 2)}\n`;
  await fs.writeFile(dataPath, payload, 'utf8');
}

export async function listSpaces() {
  return readAll();
}

export async function getSpaceById(id) {
  const spaces = await readAll();
  return spaces.find((space) => space.id === id) ?? null;
}

export async function createSpace(spaceInput) {
  const spaces = await readAll();
  const nowIso = new Date().toISOString();
  const newSpace = {
    id: randomUUID(),
    ...spaceInput,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  spaces.push(newSpace);
  await writeAll(spaces);
  await appendAuditLog({
    timestamp: nowIso,
    action: 'create',
    spaceId: newSpace.id,
    after: newSpace
  });
  return newSpace;
}

export async function updateSpace(id, patch) {
  const spaces = await readAll();
  const index = spaces.findIndex((space) => space.id === id);
  if (index === -1) return null;

  const nowIso = new Date().toISOString();
  const before = spaces[index];
  spaces[index] = {
    ...before,
    ...patch,
    id,
    updatedAt: nowIso
  };

  await writeAll(spaces);
  await appendAuditLog({
    timestamp: nowIso,
    action: 'update',
    spaceId: id,
    before,
    after: spaces[index]
  });
  return spaces[index];
}

export async function setSpaceHidden(id, hidden) {
  const spaces = await readAll();
  const index = spaces.findIndex((space) => space.id === id);
  if (index === -1) return null;

  const nowIso = new Date().toISOString();
  const before = spaces[index];
  spaces[index] = { ...before, hidden: Boolean(hidden), updatedAt: nowIso };

  await writeAll(spaces);
  await appendAuditLog({
    timestamp: nowIso,
    action: hidden ? 'hide' : 'show',
    spaceId: id,
    before,
    after: spaces[index]
  });
  return spaces[index];
}

export async function removeSpace(id) {
  const spaces = await readAll();
  const index = spaces.findIndex((space) => space.id === id);
  if (index === -1) return false;

  const [removed] = spaces.splice(index, 1);
  const nowIso = new Date().toISOString();
  await writeAll(spaces);
  await appendAuditLog({
    timestamp: nowIso,
    action: 'delete',
    spaceId: id,
    before: removed
  });
  return true;
}

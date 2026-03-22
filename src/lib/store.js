import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const dataPath = path.join(process.cwd(), 'data', 'spaces.json');

async function ensureDataFile() {
  await fs.mkdir(path.dirname(dataPath), { recursive: true });
  try {
    await fs.access(dataPath);
  } catch {
    await fs.writeFile(dataPath, '[]\n', 'utf8');
  }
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
  const newSpace = {
    id: randomUUID(),
    ...spaceInput,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  spaces.push(newSpace);
  await writeAll(spaces);
  return newSpace;
}

export async function updateSpace(id, patch) {
  const spaces = await readAll();
  const index = spaces.findIndex((space) => space.id === id);
  if (index === -1) return null;

  spaces[index] = {
    ...spaces[index],
    ...patch,
    id,
    updatedAt: new Date().toISOString()
  };

  await writeAll(spaces);
  return spaces[index];
}

export async function removeSpace(id) {
  const spaces = await readAll();
  const index = spaces.findIndex((space) => space.id === id);
  if (index === -1) return false;

  spaces.splice(index, 1);
  await writeAll(spaces);
  return true;
}

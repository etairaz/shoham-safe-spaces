import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

test('store writes audit log entries for create/update/delete', async () => {
  const originalCwd = process.cwd();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'safe-spaces-store-'));

  try {
    process.chdir(tempDir);
    const store = await import(`../src/lib/store.js?test=${Date.now()}`);

    const created = await store.createSpace({
      name: 'Audit Test Space',
      latitude: 32.0,
      longitude: 34.0,
      category: 'school',
      description: 'Test',
      openingRule: { mode: 'always' }
    });

    const updated = await store.updateSpace(created.id, {
      name: 'Audit Test Space Updated'
    });
    assert.equal(updated?.name, 'Audit Test Space Updated');

    const deleted = await store.removeSpace(created.id);
    assert.equal(deleted, true);

    const auditRaw = await fs.readFile(path.join(tempDir, 'data', 'spaces.audit.log'), 'utf8');
    const auditEntries = auditRaw.trim().split('\n').map((line) => JSON.parse(line));

    assert.equal(auditEntries.length, 3);
    assert.deepEqual(auditEntries.map((entry) => entry.action), ['create', 'update', 'delete']);
    assert.equal(auditEntries[0].spaceId, created.id);
    assert.equal(auditEntries[1].before.name, 'Audit Test Space');
    assert.equal(auditEntries[1].after.name, 'Audit Test Space Updated');
    assert.equal(auditEntries[2].before.id, created.id);
  } finally {
    process.chdir(originalCwd);
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

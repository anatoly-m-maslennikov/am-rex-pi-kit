import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { claimNative, ownerFor } from './rex-native-owner.mjs';

const id = '12345678-1234-4abc-9def-987654321012';

test('a native session remains owned across reload without routing to its old port', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rex-native-owner-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(ownerFor(id, dir), null);
  const a = claimNative(id, dir);
  t.after(() => a.close());
  assert.equal(ownerFor(id, dir).port, null);
  a.setPort(32001);
  assert.equal(ownerFor(id, dir).port, 32001);
  const previous = ownerFor(id, dir).generation;
  a.setPort(null);
  a.close({ keepDuringReload: true });
  assert.equal(ownerFor(id, dir).port, null);
  const b = claimNative(id, dir);
  t.after(() => b.close());
  assert.notEqual(ownerFor(id, dir).generation, previous);
  a.close();
  assert.notEqual(ownerFor(id, dir), null);
  b.close();
  assert.equal(ownerFor(id, dir), null);
});

test('a stale but live process blocks a duplicate without advertising a port', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rex-native-owner-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const claim = claimNative(id, dir);
  t.after(() => claim.close());
  claim.setPort(32001);
  const file = join(dir, `${id}.${process.pid}.json`);
  const old = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...old, updatedAt: Date.now() - 180_000 }));
  assert.equal(ownerFor(id, dir).port, null);
});

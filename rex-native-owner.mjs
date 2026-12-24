import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const ownerDir = () => process.env.REX_NATIVE_OWNER_DIR || join(homedir(), '.local/share/rex-pi-web-kit/native-owners');
const idPattern = /^[a-z0-9_-]{8,100}$/i;
const uuidPattern = /^[a-f0-9-]{36}$/i;

export function ownerFor(id, dir = ownerDir()) {
  if (!idPattern.test(id)) return null;
  let names;
  try { names = readdirSync(dir); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const owners = [];
  for (const name of names) {
    if (!name.startsWith(`${id}.`) || !name.endsWith('.json')) continue;
    const pid = Number(name.slice(id.length + 1, -5));
    if (!Number.isSafeInteger(pid) || pid <= 0) continue;
    try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') continue; }
    let record;
    try { record = JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (record.pid !== pid || record.id !== id || !uuidPattern.test(record.generation) ||
      !Number.isFinite(record.updatedAt)) continue;
    // A stalled owner must still block a duplicate runtime. Its old port isn't
    // routable until the native process renews its claim.
    const fresh = Date.now() - record.updatedAt <= 120_000;
    const port = fresh && Number.isInteger(record.port) && record.port > 0 && record.port < 65536 ? record.port : null;
    owners.push({ ...record, port });
  }
  if (owners.length > 1) return { conflict: true, generation: null, port: null };
  return owners[0] ?? null;
}

export function claimNative(id, dir = ownerDir()) {
  if (!idPattern.test(id)) throw new Error('Invalid Pi session ID');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const generation = randomUUID();
  const path = join(dir, `${id}.${process.pid}.json`);
  let port = null;
  let closed = false;
  function publish() {
    if (closed) return;
    const temp = `${path}.${generation}.tmp`;
    writeFileSync(temp, JSON.stringify({ id, generation, pid: process.pid, port, updatedAt: Date.now() }), { mode: 0o600 });
    try { renameSync(temp, path); } finally { rmSync(temp, { force: true }); }
  }
  publish();
  const heartbeat = setInterval(() => { try { publish(); } catch { /* keep the previous claim */ } }, 15_000);
  heartbeat.unref();
  return {
    setPort(value) { port = value; publish(); },
    close({ keepDuringReload = false } = {}) {
      closed = true;
      clearInterval(heartbeat);
      if (keepDuringReload) return;
      try {
        if (JSON.parse(readFileSync(path, 'utf8')).generation === generation) rmSync(path, { force: true });
      } catch { /* process liveness / lease expiry will remove the claim */ }
    },
  };
}

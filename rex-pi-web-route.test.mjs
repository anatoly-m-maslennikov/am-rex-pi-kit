import assert from 'node:assert/strict';
import test from 'node:test';
import { routeChat } from './rex-pi-web-route.mjs';

const id = '12345678-aaaa-aaaa-aaaa-123456789abc';
const root = '/projects/Example Project';
const cwd = `${root}/packages/web`;
const match = { label: 'Example Project', session_id: 'session:1234-abcd' };
function harness(sessions) {
  const calls = [];
  return {
    calls,
    rex: '/Applications/Rex CLI/rex',
    companion: '/home/me/.local/bin/rex-pi-web',
    run: async (bin, args) => {
      calls.push([bin, args]);
      return { stdout: JSON.stringify({ sessions }) };
    },
  };
}

test('routes by exact project-folder name, keeps cwd, and does not take focus', async () => {
  const target = harness([{ label: 'web' }, { label: 'Example Project old' }, match]);
  assert.equal(await routeChat(id, cwd, root, target), true);
  assert.deepEqual(target.calls, [
    [target.rex, ['--autostart=false', 'ls', '--json']],
    [target.rex, ['--autostart=false', 'window', 'new', '-s', match.session_id,
      '-c', cwd, '--focus=false', '--shell=none', '--json', 'Pi Web · 56789abc',
      '--', target.companion, 'attach', id]],
  ]);
});

test('skips missing, case-mismatched, duplicate, and invalid Rex targets', async () => {
  for (const sessions of [[], [{ ...match, label: 'example project' }],
    [match, { ...match, session_id: 'session:2' }], [{ ...match, session_id: '--unexpected' }]]) {
    const target = harness(sessions);
    assert.equal(await routeChat(id, cwd, root, target), false);
    assert.equal(target.calls.length, 1);
  }
});

test('rejects malformed event data before contacting Rex', async () => {
  const target = harness([match]);
  await assert.rejects(routeChat('../unsafe', cwd, root, target), /Expected/);
  await assert.rejects(routeChat(id, 'relative/path', root, target), /Expected/);
  assert.equal(target.calls.length, 0);
});

test('does not retry a tab creation that may have succeeded before timing out', async () => {
  const target = harness([match]);
  const original = target.run;
  target.run = async (...args) => {
    const result = await original(...args);
    if (target.calls.length > 1) throw new Error('timed out');
    return result;
  };
  await assert.rejects(routeChat(id, cwd, root, target), /timed out/);
  assert.equal(target.calls.length, 2);
});

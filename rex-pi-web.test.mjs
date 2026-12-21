import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./rex-pi-web.mjs', import.meta.url));
const id = 'test-session-1234';

async function fixture(t) {
  const state = { leaf: 'first', history: [['first', 'user', 'Existing history']], sent: [] };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    let body;
    if (req.method === 'GET' && path === '/api/sessions') {
      body = { sessions: [{ id, name: 'My session', cwd: '/projects/test' }] };
    } else if (req.method === 'GET' && path === `/api/sessions/${id}`) {
      body = { sessionId: id, leafId: state.leaf, context: {
        entryIds: state.history.map(([entry]) => entry),
        messages: state.history.map(([, role, content]) => ({ role, content: [{ type: 'text', text: content }] })),
      } };
    } else if (req.method === 'POST' && path === `/api/agent/${id}`) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      state.sent.push(JSON.parse(Buffer.concat(chunks)));
      body = { success: true };
    } else {
      res.statusCode = 404;
      body = { error: 'not found' };
    }
    res.writeHead(res.statusCode, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  function run(...args) {
    const child = spawn(process.execPath, [cli, ...args], { env: { ...process.env, PI_WEB_PASSWORD: '', REX_PI_WEB_URL: `http://127.0.0.1:${server.address().port}` } });
    const done = once(child, 'exit');
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (data) => { output += data; });
    child.stderr.setEncoding('utf8').on('data', (data) => { output += data; });
    t.after(() => child.kill());
    return { child, done, get output() { return output; }, async sees(fragment) {
      const expiry = Date.now() + 4000;
      while (!output.includes(fragment) && Date.now() < expiry) await new Promise((resolve) => setTimeout(resolve, 10));
      assert.ok(output.includes(fragment), output);
    } };
  }
  return { state, run };
}

test('list preserves the Pi Web catalog and accepts a project filter', async (t) => {
  const { run } = await fixture(t);
  const match = run('list', 'projects/test');
  await match.sees(`${id}  My session`);
  assert.equal((await match.done)[0], 0);
  const omitted = run('list', 'elsewhere');
  assert.equal((await omitted.done)[0], 0);
  assert.equal(omitted.output, '');
});

test('reads browser history, refuses a stale send, then sends the saved draft to the same web session', async (t) => {
  const { state, run } = await fixture(t);
  const client = run('attach', id);
  await client.sees('Attached to Pi Web session');
  assert.match(client.output, /You: Existing history/);
  state.history.push(['second', 'assistant', 'Reply from the browser session']);
  state.leaf = 'second';
  client.child.stdin.write('Rex draft\n');
  await client.sees('Nothing sent');
  assert.match(client.output, /Pi: Reply from the browser session/);
  assert.deepEqual(state.sent, []);
  client.child.stdin.write('/retry\n');
  const expiry = Date.now() + 4000;
  while (state.sent.length === 0 && Date.now() < expiry) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(state.sent, [{ type: 'prompt', message: 'Rex draft' }]);
  state.history = [['alternative', 'user', 'Different branch']];
  state.leaf = 'alternative';
  await client.sees('Pi Web switched the visible history');
  assert.match(client.output, /You: Different branch/);
  client.child.stdin.write('/quit\n');
  assert.equal((await client.done)[0], 0);
});

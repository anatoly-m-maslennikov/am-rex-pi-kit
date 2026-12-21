#!/usr/bin/env node
import { createInterface, clearLine, cursorTo } from 'node:readline';

const usage = 'Usage: node rex-pi-web.mjs list [project-filter] | attach <session-id>';
const safe = (value) => String(value ?? '').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '');
const text = (content) => typeof content === 'string' ? content :
  Array.isArray(content) ? content.filter((part) => part?.type === 'text').map((part) => part.text).join('\n') : '';

function makeApi() {
  const url = new URL(process.env.REX_PI_WEB_URL || 'http://127.0.0.1:30141');
  if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('REX_PI_WEB_URL must be a loopback origin, e.g. http://127.0.0.1:30141');
  }
  return async (path, body) => {
    const headers = { accept: 'application/json' };
    if (process.env.PI_WEB_PASSWORD) headers.authorization = `Basic ${Buffer.from(`pi:${process.env.PI_WEB_PASSWORD}`).toString('base64')}`;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      headers.origin = url.origin;
    }
    const response = await fetch(new URL(path, url), {
      headers, redirect: 'error', signal: AbortSignal.timeout(15000),
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.success === false) {
      throw new Error(safe(data?.error || `Pi Web returned HTTP ${response.status}`));
    }
    return data;
  };
}

function parseSnapshot(data, id) {
  const { entryIds, messages } = data.context ?? {};
  if (data.sessionId !== id || (data.leafId !== null && typeof data.leafId !== 'string')
    || !Array.isArray(messages) || !Array.isArray(entryIds) || messages.length !== entryIds.length
    || entryIds.some((entryId) => typeof entryId !== 'string')) {
    throw new Error('Pi Web returned an incompatible transcript; not sending');
  }
  return { leaf: data.leafId, ids: entryIds, messages };
}

async function attach(api, id) {
  if (!/^[a-z0-9_-]{8,100}$/i.test(id ?? '')) throw new Error('Use the full session ID from `list`.');
  const agent = `/api/agent/${id}`;
  const transcript = `/api/sessions/${id}?tree=summary&tail=100&deferMedia=1&deferThinking=1`;
  const getSnapshot = async () => parseSnapshot(await api(transcript), id);
  let shown;
  let pending = '';
  let closed = false;
  let refreshError;
  let queue = Promise.resolve();
  const first = await getSnapshot();
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'pi-web> ' });
  const enqueue = (action) => {
    queue = queue.then(async () => { if (!closed) await action(); }).catch((error) => show(`Error: ${error.message}`));
    return queue;
  };
  function show(message) {
    if (closed) return;
    if (process.stdout.isTTY) {
      clearLine(process.stdout, 0);
      cursorTo(process.stdout, 0);
    }
    console.log(safe(message));
    if (process.stdout.isTTY) rl.prompt(true);
  }
  function render(next, full = false) {
    const previous = shown;
    // When the tail rolls over, find the previous last entry in the new window.
    // If it disappeared, render the selected branch afresh, rather than appending
    // unrelated messages to the previous branch's display.
    const last = previous?.ids.at(-1);
    const position = last === undefined ? -1 : next.ids.lastIndexOf(last);
    const changed = previous && position < 0 && previous.leaf !== next.leaf && previous.ids.length > 0;
    if (changed) show('\n[Pi Web switched the visible history; current branch below.]');
    const from = !previous || full || changed ? 0 : position + 1;
    const lines = next.messages.slice(from).flatMap((message) => {
      if (!['user', 'assistant'].includes(message?.role)) return [];
      const body = text(message.content).trim();
      return body ? [`\n${message.role === 'user' ? 'You' : 'Pi'}: ${body}`] : [];
    });
    shown = next;
    if (lines.length) show(lines.join('\n'));
  }
  let poll;
  let lease;
  rl.once('close', () => {
    closed = true;
    clearInterval(poll);
    clearInterval(lease);
    process.stdin.unref?.();
  });
  rl.on('SIGINT', () => rl.close());
  rl.on('error', (error) => { console.error(safe(error.message)); rl.close(); });
  render(first);
  show(`Attached to Pi Web session ${id}. /history, /retry, /quit. Type in either client, not in a separate native Pi process.`);
  let polling = false;
  poll = setInterval(() => {
    if (polling) return;
    polling = true;
    void enqueue(async () => {
      try {
        render(await getSnapshot());
        if (refreshError) show('Pi Web connection restored.');
        refreshError = undefined;
      } catch (error) {
        if (!refreshError) show(`Pi Web unavailable: ${error.message}`);
        refreshError = error;
      }
    }).finally(() => { polling = false; });
  }, 2500);
  lease = setInterval(() => { void api(`${agent}/lease`, {}).catch(() => {}); }, 30000);

  rl.on('line', (raw) => {
    if (raw.trim() === '/quit') { rl.close(); return; }
    // Capture the state the user actually saw, not a newer poll queued ahead of us.
    const expected = shown?.leaf;
    void enqueue(async () => {
      const line = raw.trim();
      if (!line) return;
      if (line === '/history') { render(await getSnapshot(), true); return; }
      if (line === '/retry' && !pending) { show('No unsent draft.'); return; }
      const message = line === '/retry' ? pending : raw;
      const current = await getSnapshot().catch((error) => {
        pending = message;
        throw new Error(`${error.message}. Draft kept; use /retry after reconnecting.`);
      });
      render(current);
      if (current.leaf !== expected) {
        pending = message;
        show('History changed while you typed. Nothing sent. Review above, then /retry to send the saved draft.');
        return;
      }
      try {
        const reply = await api(agent, { type: 'prompt', message });
        if (reply.success !== true) throw new Error('Pi Web did not confirm the prompt');
        pending = '';
      } catch (error) {
        pending = message;
        show(`Send not confirmed: ${error.message}. Check Pi Web before using /retry; the server may have received it.`);
      }
    }).finally(() => { if (!closed && process.stdout.isTTY) rl.prompt(true); });
  });
}

async function main() {
  const [command, argument, ...extra] = process.argv.slice(2);
  if (extra.length || !['list', 'attach'].includes(command)) throw new Error(usage);
  const api = makeApi();
  if (command === 'attach') return attach(api, argument);
  const { sessions } = await api('/api/sessions?summary=1');
  if (!Array.isArray(sessions)) throw new Error('Pi Web returned an incompatible catalog');
  const filter = (argument ?? '').toLowerCase();
  for (const session of sessions) {
    if ([session.cwd, session.projectRoot].some((path) => String(path ?? '').toLowerCase().includes(filter))) {
      console.log(`${safe(session.id)}  ${safe(session.name || '(unnamed)')}  ${safe(session.cwd)}`);
    }
  }
}

main().catch((error) => { console.error(safe(error.message)); process.exitCode = 1; });

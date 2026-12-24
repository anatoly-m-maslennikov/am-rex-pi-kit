#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { isAbsolute, basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

export async function routeChat(id, cwd, projectRoot, { rex, companion, run }) {
  if (!/^[a-z0-9_-]{8,100}$/i.test(id ?? '') || !isAbsolute(cwd ?? '') || !isAbsolute(projectRoot ?? '')) {
    throw new Error('Expected a Pi Web session ID and absolute working and project directories.');
  }
  const label = basename(resolve(projectRoot));
  if (!label) return false;
  const { stdout } = await run(rex, ['--autostart=false', 'ls', '--json']);
  const matches = JSON.parse(stdout).sessions.filter((session) => session?.label === label);
  if (matches.length !== 1 || !/^session:[a-z0-9-]+$/i.test(matches[0].session_id ?? '')) return false;
  await run(rex, [
    '--autostart=false', 'window', 'new', '-s', matches[0].session_id,
    '-c', cwd, '--focus=false', '--shell=none', '--json', `Pi Web · ${id.slice(-8)}`,
    '--', companion, 'attach', id,
  ]);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { HOME, PATH, USER, LOGNAME, TMPDIR } = process.env;
  // The Rex command does not need Pi Web credentials or an inherited pane target.
  const run = (file, args) => promisify(execFile)(file, args, {
    env: { HOME, PATH, USER, LOGNAME, TMPDIR }, timeout: 15000,
  });
  try {
    await routeChat(...process.argv.slice(2, 5), {
      rex: process.env.REX_PI_WEB_REX_BIN || 'rex',
      companion: process.env.REX_PI_WEB_COMPANION || `${HOME}/.local/bin/rex-pi-web`,
      run,
    });
  } catch (error) {
    // Avoid logging a command line that may contain a project path.
    console.error(`[rex-pi-web] Could not open companion tab (${error.code ?? 'invalid route'}).`);
    process.exitCode = 1;
  }
}

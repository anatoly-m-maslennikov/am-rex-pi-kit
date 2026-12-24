#!/usr/bin/env python3
"""Find an exact, unique Pi session name for a restored Rex shell."""
import json
import os
import subprocess
import sys
from contextlib import suppress
from pathlib import Path


def rex(*args):
    try:
        payload = subprocess.check_output(
            ['rex', '--autostart=false', *args], stderr=subprocess.DEVNULL, timeout=2)
        return json.loads(payload)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        raise RuntimeError('Rex lookup failed') from error


def session_for(name, root):
    matches = []
    # Only primary sessions; subagent files are stored deeper in the tree.
    for path in root.glob('*/*.jsonl'):
        try:
            with path.open(encoding='utf-8') as stream:
                header = json.loads(next(stream))
                if header.get('type') != 'session':
                    continue
                latest = None
                for line in stream:
                    if 'session_info' in line:
                        event = json.loads(line)
                        if event.get('type') == 'session_info':
                            latest = event.get('name')
                if latest == name:
                    matches.append((header['id'], Path(header['cwd']), path))
        except (OSError, ValueError, KeyError, StopIteration, AttributeError):
            continue
    if len(matches) != 1:
        return None
    sid, cwd, path = matches[0]
    if cwd.is_absolute() and cwd.is_dir() and all('\n' not in str(p) and '\r' not in str(p) for p in (cwd, path)):
        return sid, cwd, path
    return None


def main():
    pane = os.environ['REX_BLOCK']
    try:
        shell_pid = int(sys.argv[1])
    except (IndexError, ValueError):
        return
    info = rex('block', 'inspect', pane, '--json')
    session_id = info['session_id']
    window_id = info['block']['window_id']
    window = next(w for w in rex('window', 'ls', '-s', session_id, '--json')['windows']
                  if w['window_id'] == window_id)
    if window['focused_block_id'] != pane or sum(len(layer['blocks']) for layer in window['layers']) != 1:
        return
    proc = rex('block', 'call', '-s', session_id, '-b', pane, 'process')
    if (proc.get('foreground') or {}).get('pid') != shell_pid:
        return
    # Only Rex's initial login shell, not a nested login shell in a pane.
    if any(p.get('name') != 'login' for p in proc.get('ancestors', [])):
        return
    name = window.get('label')
    if not name or name in {'bash', 'zsh', 'fish', 'shell', 'terminal'}:
        return
    agent = Path(os.environ.get('PI_CODING_AGENT_DIR', '~/.pi/agent')).expanduser()
    root = Path(os.environ.get('PI_CODING_AGENT_SESSION_DIR') or agent / 'sessions').expanduser().resolve()
    match = session_for(name, root)
    if not match:
        return
    sid, cwd, path = match
    # If Rex already knows a live owner in another pane, leave the shell alone.
    for session in rex('session', 'ls', '--json')['sessions']:
        other = session['session_id']
        for block in rex('block', 'ls', '-s', other, '--json')['blocks']:
            bid = block['block_id']
            if bid == pane or block.get('flavor') != 'com.superlogical.terminal.shell':
                continue
            records = rex('block', 'call', '-s', other, '-b', bid, 'program_resume_records')
            for record in records.get('records') or []:
                cmd = record.get('command') or []
                if record.get('program') == 'pi' and ('--session' in cmd and (sid in cmd or str(path) in cmd)):
                    return
        # Two identically named Rex tabs could both start before they report.
        if any(w['window_id'] != window_id and w.get('label') == name
               for w in rex('window', 'ls', '-s', other, '--json')['windows']):
            return
    print(cwd)
    print(path)


if __name__ == '__main__':
    # Leave an ordinary shell if the lookup cannot be verified.
    with suppress(OSError, ValueError, KeyError, RuntimeError, TypeError, StopIteration):
        main()

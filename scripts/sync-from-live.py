#!/usr/bin/env python3
"""Preview or copy an allowlisted set of live Rex/Pi files into this checkout."""
import argparse
import os
import re
import tempfile
from pathlib import Path

FILES = {
    '.config/rex/scripts/pi-auto-continue.sh': 'features/rex-auto-continue/pi-auto-continue.sh',
    '.config/rex/scripts/rex-pi-by-tab.py': 'features/rex-auto-continue/rex-pi-by-tab.py',
    '.pi/agent/extensions/rex-session-name.ts': 'features/rex-tab-names/rex-session-name.ts',
    '.pi/agent/extensions/rex-subagent-status.ts': 'features/rex-subagent-status/rex-subagent-status.ts',
    '.pi/agent/extensions/minimal-mode.ts': 'features/pi-tool-highlighting/minimal-mode.ts',
    '.pi/agent/themes/github-contrast-light.json': 'features/pi-github-theme/github-contrast-light.json',
    '.pi/agent/themes/github-contrast-dark.json': 'features/pi-github-theme/github-contrast-dark.json',
    '.config/bash/utilities.sh': 'features/bash-python-startup/utilities.sh',
    '.config/bash/completions.sh': 'features/bash-python-startup/completions.sh',
}

PRIVATE = re.compile(
    r'/Users/|/home/|\.ts\.net\b|\b100\.(?:6[4-9]|[789]\d|1[01]\d|12[0-7])\.\d+\.\d+\b|'
    r'\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|https?://[^/\s]+@|'
    r'-----BEGIN [^-]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{16,}|'
    r'\b[\w]*(?:PASSWORD|API_KEY|AUTH_TOKEN|ACCESS_TOKEN|ALLOWED_HOSTS)\s*=|'
    r'\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b',
    re.IGNORECASE,
)


def collect(repo, home):
    copies = []
    for source, destination in FILES.items():
        live = home / source
        target = repo / destination
        if not live.resolve(strict=True).is_relative_to(home) or not live.is_file():
            raise ValueError(f'Invalid live source: {source}')
        if not target.resolve().is_relative_to(repo) or target.is_symlink():
            raise ValueError(f'Unsafe destination: {destination}')
        content = live.read_bytes()
        if PRIVATE.search(content.decode('utf-8')):
            raise ValueError(f'Potential personal or secret data in {source}; review locally before syncing.')
        if not target.exists() or target.read_bytes() != content:
            copies.append((source, target, content, live.stat().st_mode & 0o777))
    return copies


def replace(target, content, mode):
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temp = tempfile.mkstemp(dir=target.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(content)
            os.fchmod(stream.fileno(), mode)
        os.replace(temp, target)
    finally:
        Path(temp).unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='write the repository copies (default: preview only)')
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    try:
        copies = collect(repo, Path.home().resolve())
        for source, target, content, mode in copies:
            print(f'~/{source} -> {target.relative_to(repo)}')
            if args.apply:
                replace(target, content, mode)
    except (OSError, ValueError) as error:
        parser.exit(1, f'sync-from-live: {error}\n')
    print(f'{len(copies)} file(s) {"updated" if args.apply else "would update"}.')


if __name__ == '__main__':
    main()

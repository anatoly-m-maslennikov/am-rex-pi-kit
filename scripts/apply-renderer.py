#!/usr/bin/env python3
"""Apply or revert one exact Pi 1.11.0 terminal renderer fragment."""
import argparse
import os
import tempfile
from pathlib import Path

FEATURES = ('pi-code-boxes', 'pi-lean-highlighting', 'pi-mixed-codeblocks')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('feature', choices=FEATURES)
    parser.add_argument('chunk', type=Path, help='path to the Pi 1.11.0 chunk-HXHRNNYN.js')
    parser.add_argument('--apply', action='store_true', help='write the result (default: check only)')
    parser.add_argument('--revert', action='store_true', help='reverse this feature')
    args = parser.parse_args()
    folder = Path(__file__).resolve().parents[1] / 'features' / args.feature
    try:
        before = (folder / 'before.js.txt').read_bytes()
        after = (folder / 'after.js.txt').read_bytes()
        if args.revert:
            before, after = after, before
        chunk = args.chunk.resolve(strict=True)
        if chunk.name != 'chunk-HXHRNNYN.js':
            raise ValueError('expected the Pi 1.11.0 chunk-HXHRNNYN.js')
        data = chunk.read_bytes()
        if data.count(before) != 1:
            raise ValueError('expected fragment missing or ambiguous; check version and feature order')
        result = data.replace(before, after, 1)
        if args.apply:
            # Write atomically and preserve the chunk's mode.
            with tempfile.NamedTemporaryFile(dir=chunk.parent, delete=False) as temp:
                candidate = Path(temp.name)
            try:
                candidate.write_bytes(result)
                candidate.chmod(chunk.stat().st_mode & 0o777)
                os.replace(candidate, chunk)
            finally:
                candidate.unlink(missing_ok=True)
    except (OSError, ValueError) as error:
        parser.exit(1, f'apply-renderer: {error}\n')
    print(f'{args.feature}: {"updated" if args.apply else "exact match; no change"}')


if __name__ == '__main__':
    main()

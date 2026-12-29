"""Install the portable Rex/Pi defaults, preserving unrelated user settings."""
import argparse
import json
import os
import shutil
import stat
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path

SOURCE = Path(__file__).resolve().parent / 'config'
HOME = Path.home()
CONFIG = Path(os.environ.get('XDG_CONFIG_HOME') or HOME / '.config')
AGENT = Path(os.environ.get('PI_CODING_AGENT_DIR') or HOME / '.pi/agent')
LENS = Path(os.environ.get('PI_LENS_CONFIG_PATH') or HOME / '.pi-lens/config.json')
if not os.environ.get('PI_LENS_CONFIG_PATH') and not LENS.exists() and os.environ.get('PI_CODING_AGENT_DIR'):
    candidate = AGENT / 'extensions/pi-lens.json'
    if candidate.exists():
        LENS = candidate


class Installer:
    def __init__(self, apply):
        self.apply = apply
        self.backups = Path(datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
        self.backups = HOME / '.local/state/rex-pi-playbook/backups' / self.backups

    def put(self, path, data, mode=0o644):
        existing = path.read_bytes() if path.exists() else None
        if path.is_symlink() and existing != data:
            raise ValueError(f'{path} is a symlink; update its target yourself')
        if existing == data and (not mode & 0o111 or path.stat().st_mode & stat.S_IXUSR):
            return
        print(f'{"Update" if existing is not None else "Create"} {path}')
        if not self.apply:
            return
        if existing is not None:
            backup = self.backups / path.absolute().relative_to('/')
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, backup)
            print(f'  Backup: {backup}')
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
            staging = Path(temp.name)
        try:
            staging.write_bytes(data)
            staging.chmod(stat.S_IMODE(path.stat().st_mode) | (mode & 0o111) if path.exists() else mode)
            staging.replace(path)
        finally:
            staging.unlink(missing_ok=True)

    def copy(self, source, target, mode=0o644):
        self.put(target, source.read_bytes(), mode)

    def update_json(self, path, value):
        if read_json(path) != value or not path.exists():
            self.put(path, (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode(), 0o600)


def read_json(path):
    if not path.exists():
        return {}
    try:
        value = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        raise ValueError(f'Could not read settings in {path}: {error}') from error
    if not isinstance(value, dict):
        raise TypeError(f'Expected a JSON object in {path}')
    return value


def merge_defaults(current, defaults):
    for key, value in defaults.items():
        if isinstance(value, dict) and isinstance(current.get(key), dict):
            merge_defaults(current[key], value)
        else:
            current.setdefault(key, value)


def package_source(package):
    return package.get('source', '') if isinstance(package, dict) else package


def add_mirror(installer, mirror):
    path = AGENT / 'settings.json'
    settings = read_json(path)
    packages = settings.get('packages', [])
    retained = []
    for package in packages:
        source = package_source(package)
        if source.startswith('npm:@kkkiio/pi-web-ui') or Path(source).name == 'native-mirror':
            continue
        if source == str(mirror) or ('/rex-pi-web-kit/' in source and Path(source).name.startswith('native-mirror-')):
            continue
        retained.append(package)
    settings['packages'] = [*retained, str(mirror)]
    installer.update_json(path, settings)


def install_packages(installer, defaults, settings, settings_path):
    packages = [package_source(p) for p in settings.get('packages', [])]
    wanted = defaults['packages'][:]
    if not any(Path(p.rstrip('/')).name in ('pi-lens', 'pi-lens-local') or p == 'npm:pi-lens' or p.startswith('npm:pi-lens@') for p in packages):
        wanted.append('npm:pi-lens@4.8.0')
    missing = [p for p in wanted if not any(s == p or s.startswith(p + '@') for s in packages)]
    for package in missing:
        print(f'Install {package}', flush=True)
        if installer.apply:
            subprocess.run(['pi', 'install', package], check=True)
    return read_json(settings_path) if installer.apply and missing else settings


def setup_bash(installer):
    source = SOURCE / 'bash/rex-command-env.sh'
    env = CONFIG / 'bash/rex-command-env.sh'
    legacy = CONFIG / 'bash/command-env.sh'
    bashrc = HOME / '.bashrc'
    body = bashrc.read_bytes() if bashrc.exists() else b''
    if legacy.exists() and legacy.read_bytes() == source.read_bytes() and b'source ~/.config/bash/command-env.sh' in body:
        return
    installer.copy(source, env)
    path = '"${XDG_CONFIG_HOME:-$HOME/.config}/bash/rex-command-env.sh"'
    hook = f'[[ ! -r {path} ]] || source {path}'
    if hook.encode() not in body:
        installer.put(bashrc, body.rstrip(b'\n') + ('\n\n# Rex-only Superfile previews\n' + hook + '\n').encode())


def set_up(installer, args):
    defaults = read_json(SOURCE / 'pi/settings.defaults.json')
    settings_path = AGENT / 'settings.json'
    settings = read_json(settings_path)
    lens = read_json(LENS)
    rex_init = Path(os.environ.get('REX_CONFIG') or CONFIG / 'rex/init.lua')
    rex_source = SOURCE / 'rex/init.lua'
    if rex_init.exists() and rex_init.read_bytes() != rex_source.read_bytes() and not args.replace_rex:
        raise ValueError(f'{rex_init} already has a different config. Merge manually or use --replace-rex (backup made).')
    if not args.skip_packages:
        settings = install_packages(installer, defaults, settings, settings_path)
    merge_defaults(settings, {key: value for key, value in defaults.items() if key not in ('packages', 'extensions')})
    if not args.keep_builtin_mcp:
        extensions = settings.setdefault('extensions', [])
        for extension in defaults['extensions']:
            if extension not in extensions:
                extensions.append(extension)
    lens.setdefault('widget', {})['visible'] = read_json(SOURCE / 'pi/pi-lens.defaults.json')['widget']['visible']
    keys_path = AGENT / 'keybindings.json'
    keys = read_json(keys_path)
    merge_defaults(keys, read_json(SOURCE / 'pi/keybindings.json'))
    installer.copy(SOURCE / 'rex/keybindings.lua', rex_init.parent / 'keybindings.lua')
    installer.copy(rex_source, rex_init)
    for path in sorted((SOURCE / 'rex/scripts').iterdir()):
        installer.copy(path, CONFIG / 'rex/scripts' / path.name, 0o755 if path.name == 'rex-restore-pi' else 0o644)
    for folder, suffix in (('extensions', '*.ts'), ('themes', '*.json')):
        for path in sorted((SOURCE / 'pi' / folder).glob(suffix)):
            installer.copy(path, AGENT / folder / path.name)
    plugin = SOURCE.parent / 'readline-word-case' / 'index.ts'
    installer.copy(plugin, AGENT / 'extensions/readline-word-case.ts')
    installer.update_json(settings_path, settings)
    installer.update_json(keys_path, keys)
    goal_path = AGENT / 'pi-goal.json'
    goal = read_json(goal_path)
    merge_defaults(goal, read_json(SOURCE / 'pi/pi-goal.defaults.json'))
    installer.update_json(goal_path, goal)
    installer.update_json(LENS, lens)
    if not (HOME / '.hushlogin').exists():
        installer.put(HOME / '.hushlogin', b'')
    if not args.skip_bash:
        setup_bash(installer)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='write files; default only prints the plan')
    parser.add_argument('--replace-rex', action='store_true', help='back up and replace a different Rex init.lua')
    parser.add_argument('--skip-packages', action='store_true', help='do not run pi install')
    parser.add_argument('--skip-bash', action='store_true', help='do not edit Bash startup')
    parser.add_argument('--keep-builtin-mcp', action='store_true', help='leave existing Pi MCP settings alone')
    parser.add_argument('--register-mirror', type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    io = Installer(args.apply)
    try:
        if args.register_mirror:
            add_mirror(io, args.register_mirror.resolve(strict=True))
        else:
            set_up(io, args)
    except (AttributeError, OSError, ValueError, TypeError, subprocess.CalledProcessError) as error:
        parser.exit(1, f'Install stopped: {error}\n')
    if not args.apply:
        print('Preview only. Pass --apply to install.')


if __name__ == '__main__':
    main()

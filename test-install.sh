#!/bin/bash
# Exercise file installation and upgrades without accessing the real user's files.
set -euo pipefail
cd "$(dirname "$0")"
temp=$(mktemp -d "${TMPDIR:-/tmp}/rex-playbook-test.XXXXXX")
trap 'rm -rf "$temp"' EXIT
export HOME="$temp/home with spaces"
export XDG_CONFIG_HOME="$temp/config"
export PI_CODING_AGENT_DIR="$temp/pi"
unset REX_CONFIG PI_LENS_CONFIG_PATH
mkdir -p "$PI_CODING_AGENT_DIR/extensions" "$temp/native-mirror" "$HOME"
settings="$PI_CODING_AGENT_DIR/settings.json"
lens="$PI_CODING_AGENT_DIR/extensions/pi-lens.json"
printf '%s\n' '{"theme":"keep-me","packages":["npm:@kkkiio/pi-web-ui","npm:keep-me"],"compaction":{"keepRecentTokens":9000}}' > "$settings"
printf '%s\n' '{"widget":{"position":"above"},"format":{"enabled":false}}' > "$lens"
./install.sh --skip-packages >/dev/null
test ! -e "$XDG_CONFIG_HOME"
./install.sh --apply --skip-packages >/dev/null
test -z "$(./install.sh --apply --skip-packages)"
goal_config="$PI_CODING_AGENT_DIR/pi-goal.json"
python3 -c 'import json, sys; assert json.load(open(sys.argv[1]))["idleCooldownSeconds"] == 30' "$goal_config"
printf '%s\n' '{"idleCooldownSeconds":45}' > "$goal_config"
./install.sh --apply --skip-packages >/dev/null
python3 -c 'import json, sys; assert json.load(open(sys.argv[1]))["idleCooldownSeconds"] == 45' "$goal_config"
test -f "$HOME/.hushlogin"
test -x "$XDG_CONFIG_HOME/rex/scripts/rex-restore-pi"
printf '\n-- pretend this is a user change\n' >> "$XDG_CONFIG_HOME/rex/init.lua"
if ./install.sh --apply --skip-packages >/dev/null 2>&1; then
  printf 'Installer unexpectedly replaced a custom Rex config\n' >&2
  exit 1
fi
./install.sh --apply --skip-packages --replace-rex >/dev/null
cmp config/rex/init.lua "$XDG_CONFIG_HOME/rex/init.lua"
test "$(find "$HOME/.local/state/rex-pi-playbook/backups" -name init.lua | wc -l | tr -d ' ')" -eq 1
python3 install.py --apply --register-mirror "$temp/native-mirror" >/dev/null
python3 - "$settings" "$lens" "$temp/native-mirror" <<'PY'
import json
import sys
from pathlib import Path

settings, lens, mirror = map(Path, sys.argv[1:])
with settings.open() as file:
    settings_data = json.load(file)
with lens.open() as file:
    lens_data = json.load(file)
assert settings_data['theme'] == 'keep-me'
assert settings_data['packages'] == ['npm:keep-me', str(mirror.resolve())]
assert settings_data['compaction']['keepRecentTokens'] == 9000
assert settings_data['compaction']['modelOverrides']['openai-codex/gpt-6.2-sol']['reserveTokens'] == 50000
assert lens_data['widget'] == {'position': 'above', 'visible': False}
assert not lens_data['format']['enabled']
PY
printf 'Core installer smoke passed\n'

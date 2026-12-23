#!/bin/bash
# Install the watcher and LaunchAgent definition; loading/reloading is explicit.
set -eu
src=$(cd "$(dirname "$0")" && pwd -P)
runtime="$HOME/.local/share/rex-pi-web-kit"
agent="$HOME/Library/LaunchAgents/local.pi-web.plist"
logs="$HOME/Library/Logs"

mkdir -p "$runtime" "$(dirname "$agent")" "$logs"
install -m 755 "$src/watch-pi-web" "$src/start-pi-web" "$runtime/"
tmp=$(mktemp "$agent.XXXXXX")
trap 'rm -f "$tmp"' EXIT
cp "$src/local.pi-web.plist" "$tmp"
plutil -replace ProgramArguments.1 -string "$runtime/watch-pi-web" "$tmp"
plutil -replace WorkingDirectory -string "$HOME" "$tmp"
plutil -replace StandardOutPath -string "$logs/pi-web.log" "$tmp"
plutil -replace StandardErrorPath -string "$logs/pi-web.error.log" "$tmp"
plutil -lint "$tmp"
chmod 644 "$tmp"
mv "$tmp" "$agent"
printf 'Installed %s\nLoad with: launchctl bootstrap gui/$(id -u) "%s"\n' "$agent" "$agent"

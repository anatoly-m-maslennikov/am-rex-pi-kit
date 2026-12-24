#!/bin/bash
# Install the watcher and LaunchAgent definition; loading/reloading is explicit.
set -eu
src=$(cd "$(dirname "$0")" && pwd -P)
runtime="$HOME/.local/share/rex-pi-web-kit"
agent="$HOME/Library/LaunchAgents/local.pi-web.plist"
logs="$HOME/Library/Logs"

mkdir -p "$runtime" "$(dirname "$agent")" "$logs"
install -m 755 "$src/watch-pi-web" "$src/start-pi-web" "$src/../rex-pi-web-route.mjs" "$runtime/"
tmp=$(mktemp "$agent.XXXXXX")
trap 'rm -f "$tmp"' EXIT
cp "$src/local.pi-web.plist" "$tmp"
plutil -replace ProgramArguments.1 -string "$runtime/watch-pi-web" "$tmp"
plutil -replace WorkingDirectory -string "$HOME" "$tmp"
plutil -replace StandardOutPath -string "$logs/pi-web.log" "$tmp"
plutil -replace StandardErrorPath -string "$logs/pi-web.error.log" "$tmp"
plutil -lint "$tmp"
chmod 644 "$tmp"
if [[ -e $agent ]] && ! cmp -s "$agent" "$tmp"; then
  backup=$(mktemp "$runtime/launch-agent.backup.XXXXXX")
  cp -p "$agent" "$backup"
  printf 'Previous LaunchAgent saved to %s\n' "$backup"
fi
if ! cmp -s "$agent" "$tmp"; then
  mv "$tmp" "$agent"
fi
printf 'Installed %s\nLoad with: launchctl bootstrap gui/$(id -u) "%s"\n' "$agent" "$agent"

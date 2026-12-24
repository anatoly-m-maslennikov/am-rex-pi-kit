#!/bin/bash
# Stage pinned Pi Web and its native Pi mirror before touching live configuration.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd -P)
kit="$src"
runtime="$HOME/.local/share/rex-pi-web-kit"
web_commit=216256170b09d537383fa568cd27c1303ed8bfb4
web_source=${PI_WEB_SOURCE:-https://github.com/agegr/pi-web.git}
case ${1:-} in
  --stage-only|--apply) test "$#" -eq 1 ;;
  *) printf 'Usage: bash install-web.sh --stage-only|--apply\n'; exit 2 ;;
esac
if [[ $1 == --apply && $(uname -s) != Darwin ]]; then
  printf 'The Rex LaunchAgent requires macOS.\n' >&2
  exit 2
fi
for cmd in git node npm tar python3; do command -v "$cmd" >/dev/null; done
mkdir -p "$runtime"
stage=$(mktemp -d "$runtime/playbook-web.XXXXXX")
ready=false
trap 'if ! $ready; then rm -rf "$stage"; fi' EXIT

# A fresh checkout is required: do not patch anyone's working tree.
git init -q "$stage/web"
git -C "$stage/web" fetch --depth=1 "$web_source" "$web_commit"
git -C "$stage/web" checkout -q --detach FETCH_HEAD
for patch in 0001-readable-subagent-reports pi-web-0.24.1-rex-new-chat pi-web-0.24.1-rex-owner; do
  git -C "$stage/web" apply "$kit/patches/$patch.patch"
done
install -m 644 "$kit/rex-native-owner.mjs" "$stage/web/lib/"
install -m 644 "$kit/native-bridge/RexNativeGate.tsx.template" "$stage/web/components/RexNativeGate.tsx"
route="$stage/web/app/api/rex-native/[...parts]"
mkdir -p "$route"
install -m 644 "$kit/native-bridge/route.ts.template" "$route/route.ts"

archive=$(cd "$stage" && npm pack --silent @kkkiio/pi-web-ui@0.4.0)
mkdir "$stage/native-mirror"
tar -xzf "$stage/$archive" --strip-components=1 -C "$stage/native-mirror"
rm "$stage/$archive"
git -C "$stage/native-mirror" apply "$kit/patches/pi-web-ui-0.4.0-rex-owner.patch"
install -m 644 "$kit/rex-native-owner.mjs" "$stage/native-mirror/extensions/"
install -m 644 "$kit/native-relay-browser.js" "$stage/native-mirror/dist/rex-native-relay.js"
# npm publishes the prebuilt UI; its source-only prepare script is not needed.
(cd "$stage/native-mirror" && npm install --ignore-scripts --omit=dev --omit=peer)
(cd "$stage/web" && npm ci && NEXT_TELEMETRY_DISABLED=1 npm run build)
test -f "$stage/web/.next/BUILD_ID"
ready=true
printf 'Pi Web: %s\nNative mirror: %s\n' "$stage/web" "$stage/native-mirror"
[[ $1 == --apply ]] || exit 0

# Install on disk, but do not bounce an active watcher or Pi process.
python3 "$src/install.py" --apply --register-mirror "$stage/native-mirror"
bash "$kit/macos/install.sh"
install -m 755 "$kit/rex-pi-web.mjs" "$runtime/rex-pi-web.mjs"
config_dir=${XDG_CONFIG_HOME:-$HOME/.config}/rex-pi-web-kit
mkdir -p "$config_dir" "$HOME/.local/bin"
if [[ ! -e "$HOME/.local/bin/rex-pi-web" && ! -L "$HOME/.local/bin/rex-pi-web" ]]; then
  install -m 755 "$kit/macos/rex-pi-web" "$HOME/.local/bin/rex-pi-web"
fi
local_env=$(mktemp "$runtime/playbook-web.env.XXXXXX")
{
  printf 'PI_WEB_BIN=%q\n' "$stage/web/bin/pi-web.js"
  printf 'export REX_NATIVE_MIRROR_DIST=%q\n' "$stage/native-mirror/dist"
  printf 'export REX_PI_WEB_ON_NEW_CHAT=%q\n' "$runtime/rex-pi-web-route.mjs"
  if command -v rex >/dev/null; then
    printf 'export REX_PI_WEB_REX_BIN=%q\n' "$(command -v rex)"
  fi
} > "$local_env"
mv -f "$local_env" "$runtime/playbook-web.env"
printf 'Installed on disk. Existing env.sh overrides generated defaults. No service was restarted.\n'

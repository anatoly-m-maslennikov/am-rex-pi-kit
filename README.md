# AMM Rex Pi Kit

A portable macOS setup for Rex and Pi, with optional phone access through Pi Web. See [Setup](SETUP.md) for prerequisites, installer options, and verification.

```sh
./install.sh                # Preview the terminal setup
./install.sh --apply        # Install the terminal setup
./install-web.sh --apply    # Optional: build Pi Web and install its watcher without starting it
```

## Features

| Area | What the kit provides |
|---|---|
| **Rex** | **⌘T** opens and focuses a new tab immediately after the current one, in the focused pane’s directory. Native Pi’s `/name` updates the Rex tab label. Quiet login and Rex-only Kitty previews for Superfile are included. |
| **Pi floats** | `/btw [question]` opens a fresh, read-only Rex float with a short excerpt of the main conversation. `/fork` opens a separate saved copy of the conversation in a Rex float. |
| **Pi shortcuts** | **Ctrl+Enter** submits or steers; **Enter** queues; **Ctrl+R** restores the queue. **Ctrl+T** opens the tree; **Page Up/Down** jumps between messages; **Ctrl+U/D** edits the draft; **⌘⇧F** searches; **Ctrl+G** jumps to the end. **⌥M** opens the model picker and **⌥E** opens the effort picker. **Ctrl+S** interrupts and **Ctrl+L** clears the draft; exit with `/quit`. |
| **[Readline word case](readline-word-case/)** | **⌥U/L/C** uppercase, lowercase, or capitalize the rest of the word in the draft. |
| **Native timestamps** | User and assistant messages show local time at the top right, with the date on every message from before today. An optional version-specific patch adds timestamps to live messages as well as restored history. |
| **Diagnostics and UI** | The pi-lens widget starts hidden, with diagnostics still enabled. Local pi-lens and pi-goal fixes are included as optional patches. The kit also includes Pi themes, optional renderer tweaks, and a 50,000-token compaction reserve for `openai-codex/gpt-6.2-sol`. |
| **Goal mode** | The optional pi-goal patch isolates each session’s goal state, waits for the main session and subagents to be idle for a configurable period, and stops on blockers. When operator input is needed, Pi asks one question at a time. |
| **Pi Web** | Phone access uses the same native Pi process for registered Rex chats, with no dedicated server tab. The loopback listener runs only while Rex.app is open. Large chats sync recent messages without the browser branch tree; the full history stays in native Pi. Browser-owned chats can open a companion tab in a uniquely matching Rex session. |
| **Global quote paste** | The optional Karabiner and Swift helper turns **⌘⇧V** into Markdown quote-paste, adds two trailing newlines, and restores the clipboard. No Pi or Rex extension is needed. |

The installers don’t copy chat history or credentials, configure Tailscale, or restart existing services. Karabiner and the local source patches are not applied automatically.

## Manual Pi Web integration

1. Install Pi Web and Node.js. For the upstream build, a pinned option is `npm install -g @agegr/pi-web@0.23.0`. The optional [subagent reports patch](https://github.com/anatoly-m-maslennikov/pi-web-subagent-reports) is maintained separately.
2. If needed, create `${XDG_CONFIG_HOME:-$HOME/.config}/rex-pi-web-kit/env.sh` with `PI_WEB_BIN=/absolute/path/to/pi-web` to select your installed build. Keep any `PI_WEB_ALLOWED_HOSTS` or `PI_WEB_PASSWORD` exports in that local file, not this repository.
3. From the kit checkout, run:

   ```sh
   bash macos/install.sh
   launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/local.pi-web.plist"
   ```

   If a `local.pi-web` job is already loaded, wait for active Pi Web work to finish, run `launchctl bootout "gui/$(id -u)/local.pi-web"`, then bootstrap the new definition. Stop any separate Pi Web server already using port 30141 first.

The macOS LaunchAgent watches for **Rex.app**, not the Rex server. Pi Web starts when the app opens, restarts on exit while the app is open, and stops after the app quits. The backend listens only on `127.0.0.1:30141`. If you already use Tailscale Serve to proxy that port, the URL is unchanged. Logs are in `~/Library/Logs/pi-web.log` and `~/Library/Logs/pi-web.error.log`.

To uninstall, boot out `local.pi-web` as above and remove its plist from `~/Library/LaunchAgents`. This does not touch Pi session files.

## Use the terminal companion

Pi Web remains the only agent runtime for an attached chat. The companion reads and sends through the same server as the browser; it doesn't launch `pi` or write session files itself.

Keep Pi Web running and exit any **native Pi terminal for that same session** before attaching. Other sessions can still run in native Pi.

```sh
node rex-pi-web.mjs list
node rex-pi-web.mjs list project-name
node rex-pi-web.mjs attach SESSION_ID
```

Run `attach` in Rex, then select the same session in Pi Web and send from either interface. `attach` needs the full ID. Use `/history` to reprint the recent history, `/retry` to send an unsent draft after reviewing the history, and `/quit` or Ctrl+C to detach. If a send timed out, check the browser before `/retry`; it may already have been accepted.

Requires a current Node.js with native `fetch` (Node 22+ recommended) and the local Pi Web server. It defaults to `http://127.0.0.1:30141`; set `REX_PI_WEB_URL` for a different loopback origin and `PI_WEB_PASSWORD` in the environment if the server requires it. Remote URLs are intentionally unsupported.

This client displays text from Pi Web's recent transcript and refreshes about every 2.5 seconds; it doesn't render live token deltas, file previews, or extension dialogs. Keep the browser for those and branch selection. Before a terminal send it verifies the displayed leaf against a fresh snapshot and preserves the draft if they differ. The check isn't atomic with send (Pi Web's current API doesn't take an expected leaf), so avoid switching branches in the browser at the exact moment you send. Another native Pi process can still modify the same log externally; this client doesn't lock it.

## Automatically open new Pi Web chats in Rex (optional)

Name each Rex session exactly after its project folder. After the first real user message in a new Pi Web chat, the integration opens a background tab in the uniquely matching Rex session. It uses Pi Web's project root for the match and the chat's working directory for the tab. Blank drafts, reopened chats, native Pi chats, and projects without a unique match don't open tabs. Each tab attaches to the same chat through the companion, not a separate `pi` process.

Apply `patches/pi-web-0.24.1-rex-new-chat.patch` to the Pi Web 0.24.1 source and rebuild it. Install the kit as above, and make the companion available as `~/.local/bin/rex-pi-web` (or set `REX_PI_WEB_COMPANION` to its absolute executable path). In the kit's local `env.sh`, select the patched build as described above and add:

```sh
export REX_PI_WEB_ON_NEW_CHAT="$HOME/.local/share/rex-pi-web-kit/rex-pi-web-route.mjs"
# Set this if Rex is not on the launcher's PATH:
# export REX_PI_WEB_REX_BIN="/absolute/path/to/rex"
```

If Pi Web requires a password, arrange for the companion executable to load `PI_WEB_PASSWORD` from your local configuration; don't pass it through Rex tab arguments. Remove `REX_PI_WEB_ON_NEW_CHAT` to disable routing on the next Pi Web start. The Tailscale URL and Rex.app lifecycle are unchanged.

## Sync portable files from a live setup

The live setup is the source of truth. See [features/](features/) for the copies, organized one feature per folder. The sync script previews by default and copies only allowlisted files when you pass `--apply`. It never writes back to the live setup, commits, or pushes. It excludes full shell profiles, session logs, LaunchAgent settings, credentials, and local service configuration. An automated privacy check rejects common private values; review the diff before publishing.

```sh
python3 scripts/sync-from-live.py
python3 scripts/sync-from-live.py --apply
```

## Open a native Rex chat from the Pi Web picker (optional)

This bridge is separate from the terminal companion. Pi Web keeps its catalog and normal browser-owned chats. Selecting a chat already open in a registered **native Pi in Rex** opens its browser mirror in the picker instead of starting a second Pi runtime. If the mirror is temporarily unavailable, Pi Web refuses the duplicate rather than taking over.

For Pi Web 0.24.1, apply `patches/pi-web-0.24.1-rex-owner.patch`, copy `rex-native-owner.mjs` into `lib/`, and copy the `native-bridge/` templates into `components/RexNativeGate.tsx` and `app/api/rex-native/[...parts]/route.ts`. Rebuild Pi Web. Test against the pinned `@kkkiio/pi-web-ui` 0.4.0 build: copy it to a local Pi package, apply `patches/pi-web-ui-0.4.0-rex-owner.patch`, copy `rex-native-owner.mjs` into its `extensions/`, and copy `native-relay-browser.js` into its `dist/` as `rex-native-relay.js`. Configure Pi to load that local mirror **instead of** the npm extension, and set `REX_NATIVE_MIRROR_DIST` in the launcher's local `env.sh` to that package's `dist/`.

The native mirror listens on a private loopback port. Browser requests go through Pi Web's existing origin and authentication checks; there's no new public port or URL. Existing native Rex Pi panes need one idle `/reload` after installation. The bridge does not take over an already running turn or move web-owned chats into native Pi. Until a native pane has registered, the picker cannot recognize it. Choose a single interface when running an unregistered chat.

To smoke-test the staged builds with a disposable Pi terminal and no provider traffic:

```sh
python3 native-bridge/smoke.py /path/to/built-pi-web /path/to/adapted-pi-web-ui
```

## Tests

```sh
node --test --test-timeout=10000 rex-pi-web*.test.mjs
```

Tests use mock Pi Web and Rex responses: no model requests, no changes to existing chats or tabs.

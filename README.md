# Rex Pi Web Kit

Run **Pi Web** (`@agegr/pi-web`) alongside Rex on macOS, with no server tab. The kit also includes an optional terminal companion for attaching to the same sessions as the browser. It is not the separate Pi `/webui` extension.

## Install the macOS integration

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

## Tests

```sh
node --test --test-timeout=10000 rex-pi-web.test.mjs
```

Tests use a disposable mock Pi Web server: no model requests, no changes to existing chats.

# Rex ↔ Pi Web Sync

A local Rex terminal companion for **Pi Web** (`@agegr/pi-web`), not a plugin inside Pi's native TUI or the separate `/webui` mirror. It keeps Pi Web as the only agent runtime for an attached chat. The browser keeps its regular session picker, and the Rex client reads and sends through the same Pi Web server. It doesn't launch `pi` or write session files itself.

## Use

Keep Pi Web running and exit any **native Pi terminal for that same session** before attaching. Other sessions can still run in native Pi.

```sh
node ~/Documents/My_Repos/rex-pi-web-sync/rex-pi-web.mjs list
node ~/Documents/My_Repos/rex-pi-web-sync/rex-pi-web.mjs list project-name
node ~/Documents/My_Repos/rex-pi-web-sync/rex-pi-web.mjs attach SESSION_ID
```

Run `attach` in Rex, then select the same session in Pi Web and send from either interface. `attach` needs the full ID. Use `/history` to reprint the recent history, `/retry` to send an unsent draft after reviewing the history, and `/quit` or Ctrl+C to detach. If a send timed out, check the browser before `/retry`; it may already have been accepted.

Requires a current Node.js with native `fetch` (Node 22+ recommended) and the local Pi Web server. It defaults to `http://127.0.0.1:30141`; set `REX_PI_WEB_URL` for a different loopback origin and `PI_WEB_PASSWORD` in the environment if the server requires it. Remote URLs are intentionally unsupported.

This client displays text from Pi Web's recent transcript and refreshes about every 2.5 seconds; it doesn't render live token deltas, file previews, or extension dialogs. Keep the browser for those and branch selection. Before a terminal send it verifies the displayed leaf against a fresh snapshot and preserves the draft if they differ. The check isn't atomic with send (Pi Web's current API doesn't take an expected leaf), so avoid switching branches in the browser at the exact moment you send. Another native Pi process can still modify the same log externally; this client doesn't lock it.

## Tests

```sh
node --test --test-timeout=10000 rex-pi-web.test.mjs
```

Tests use a disposable mock Pi Web server: no model requests, no changes to existing chats.

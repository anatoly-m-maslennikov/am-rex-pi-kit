# Rex + Pi on macOS

A portable snapshot of the Rex and Pi setup: project-local tabs, native Pi, and optional phone access through Pi Web. This is not a backup of the Mac or of Pi conversations.

## Install the terminal setup

Prerequisites: macOS, [Rex](https://www.superlogical.com/rex), Pi (tested on 1.11.0), Python 3.10+, and `pi` and `rex` on your PATH. Use Bash for the Superfile startup snippet. Install Superfile separately if you use it.

```sh
cd amm-rex-pi-kit
./install.sh          # preview; no writes or package installs
./install.sh --apply  # install on disk; does not restart Rex or Pi
```

The installer copies Rex `init.lua` and `keybindings.lua`, Pi extensions and themes, and quiet-login and Bash defaults. It merges Pi settings and keybindings without replacing existing custom entries. The pi-lens widget is hidden without disabling diagnostics. Only Codex `gpt-6.2-sol` gets the 50,000-token reserve, and only if no reserve is already set. Missing Pi packages are installed, including published pi-lens 4.8.0 unless a local pi-lens package is already configured.

A different existing Rex config stops the installer. Merge manually or pass `--replace-rex` to back it up and replace it. Changed files are backed up under `~/.local/state/rex-pi-playbook/backups/`. Options: `--skip-packages`, `--skip-bash`, and `--keep-builtin-mcp` (retain Pi's built-in MCP alongside your existing setup). On a fresh Bash login setup, ensure `~/.bash_profile` sources `~/.bashrc` for the Superfile snippet. Quiet login does not delete local mail or change cron jobs.

Run `rex config reload` to pick up the Rex config. In idle Pi panes, run `/reload` to load the extensions; start a new Pi process if pi-lens still has the old widget preference cached.

| Action | Result |
|---|---|
| `⌘T` | Open a Rex tab immediately to the right, in the focused pane’s folder, and switch to it. The `+` button is unchanged. |
| `/name Title` | Updates the containing Rex tab label in native Pi. |
| `/btw [question]` | Rex float with a fresh, ephemeral, read-only side chat and a bounded excerpt from the main conversation. |
| `/fork` | Rex float with a separate saved fork of the conversation. |
| `/quit` in a float | Closes the float without closing the original Pi. |

The archived-session preview is available in the Rex command palette. To opt into Bash auto-continue, source the bundled `pi-auto-continue.sh` from your interactive Rex login startup. The installer does not add that hook automatically. The optional Pi 1.11.0 renderer tweaks are stored in [`features/`](features/) and are not applied by default. See `python3 scripts/apply-renderer.py --help`.

In Pi, **Ctrl+L** clears the draft without exiting, **Ctrl+U/D** jumps between messages in the fullscreen transcript, and `/quit` exits. **Ctrl+B/F** moves by word; **Alt+B/F** moves by character.

The following are also preserved, but are not automatically applied:

- `config/karabiner/`: the global **⌘⇧V** quote-paste rule and its Swift/JavaScript sources. Build the binary with `swiftc -O paste-quote.swift -o paste-quote-native`, then place the binary and scripts under `~/.config/karabiner/`. Import or merge the rule into the selected profile. The native helper needs Accessibility permission. `navigation-rules.json` adds plain **fn+H/J/K/L** for arrows and **fn+Shift** or **fn+⌘** for Home/Page Down/Page Up/End; merge these in place of any older versions of the same rules. `rex-pane-rules.json` maps **⌘⇧T** to New Floating Pane and **⌘⇧W** to Undo Close in Rex only.
- `patches/pi-goal-0.1.7-branch-status.patch`: apply to a clean `pi-goal` 0.1.7 package for session-isolated goal state, idle-only automatic continuation, and a separate **Blocked** status. If no useful work can proceed without operator input or an external prerequisite, Pi records the exact question, decision, or evidence needed to resume and waits for `/goal resume [answer]`. Two automatic runs without new recorded evidence also mark the goal Blocked. `/goal status` explains what the idle gate is waiting for. The installer defaults to `{"idleCooldownSeconds": 30}` in `~/.pi/agent/pi-goal.json` (or under `$PI_CODING_AGENT_DIR`), without replacing an existing preference. Reload Pi after changing it. `0` disables the cooldown but keeps the idle gate.
- `patches/pi-1.11.0-live-transcript-timestamps.patch`: apply from the installed Pi 1.11.0 package root and restart Pi to show timestamps on incoming messages. The bundled extension can show timestamps in restored transcripts without patching Pi.
- `patches/tintinweb-pi-subagents-0.27.0-panel-shortcuts.patch`: apply to `@tintinweb/pi-subagents` 0.27.0 for **⌥A** and **⌥⇧A** panel toggles and removal of the stale Fleet View interrupt hint.
- `patches/pi-lens-local.patch`: snapshot of the local pi-lens source changes against `0ec707b2dae8d60e63064a3029db03988855578e`, including OpenGrep warmup, scanner separation, and widget reconciliation. Apply against the matching checkout and build there. Project-specific diagnostics are not included.

## Optional: build and install phone access

Requires Git, npm, current Node.js (22+), and the same Pi installation. This builds Pi Web **0.24.1** and the patched **`@kkkiio/pi-web-ui` 0.4.0** native mirror. It preserves subagent report formatting, routes new browser-owned chats to matching Rex sessions, and keeps native Rex-owned chats on their existing Pi process. Large native sessions sync a bounded window of recent messages without the browser branch tree. The full transcript remains in native Pi, and oversized individual entries can be omitted from the browser view.

```sh
./install-web.sh --stage-only   # build into a new versioned directory; no activation
./install-web.sh --apply        # build and install on disk; no running process restarted
```

On a fresh install, load the per-user watcher:

```sh
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/local.pi-web.plist"
```

If the job is already loaded, wait for idle Pi Web sessions before booting it out and bootstrapping it again. Native Rex Pi panes need one idle `/reload`. The watcher runs Pi Web only while **Rex.app** is open. Pi Web binds only to `127.0.0.1:30141`. The installer does not configure Tailscale, publish the listener, change an existing URL, or copy authentication data. Set passwords, allowed hosts and any custom service overrides in the private `${XDG_CONFIG_HOME:-$HOME/.config}/rex-pi-web-kit/env.sh`; existing values there override generated defaults, including any old `PI_WEB_BIN` or `REX_NATIVE_MIRROR_DIST`.

No chat logs, auth files, private hostnames, project mappings, machine-specific overrides, or runtime state are included. OmniWM and project-specific settings are outside this playbook.

## Verify

```sh
bash test-install.sh
node --test --test-timeout=10000 rex-*.test.mjs
python3 native-bridge/smoke.py /path/from/staging/web /path/from/staging/native-mirror
```

The smoke test runs a disposable Pi TUI plus Pi Web on local port 30143. It does not send model requests. The sources include the original Rex Pi Web integration, [pi-web-subagent-reports](https://github.com/anatoly-m-maslennikov/pi-web-subagent-reports), and the pinned upstream versions above.

# Rex and Pi features

Each folder contains one feature. These are copies of live changes, not a replacement for the live setup. The scripts do not commit or push. Review changes before publication.

| Feature | What the folder contains |
|---|---|
| [`rex-auto-continue`](rex-auto-continue/) | Exact tab-name fallback when native Rex resume restores a login shell instead of Pi. |
| [`rex-tab-names`](rex-tab-names/) | Pi extension that keeps a Rex tab name in sync with the Pi session name. |
| [`rex-subagent-status`](rex-subagent-status/) | Pi extension that reports active subagents separately to Rex. |
| [`pi-github-theme`](pi-github-theme/) | Light and dark themes: high contrast for chat, muted colors for tools and reports. |
| [`pi-agent-widgets`](pi-agent-widgets/) | Example configuration for a bottom-only agent list. |
| [`pi-tool-highlighting`](pi-tool-highlighting/) | Local tool renderer with quieter headers, Bash highlighting, and Python one-shots. |
| [`pi-code-boxes`](pi-code-boxes/) | Changes terminal Markdown fences into bordered boxes. |
| [`pi-lean-highlighting`](pi-lean-highlighting/) | Adds Lean 4 coloring to fenced blocks. |
| [`pi-mixed-codeblocks`](pi-mixed-codeblocks/) | Colors literal Python embedded in shell fences. |
| [`pi-web-subagent-reports`](pi-web-subagent-reports/) | Pi Web frontend patch and its regression test. |
| [`bash-python-startup`](bash-python-startup/) | Bash startup snippets that use the active Python for pip and Homebrew's pipx completion. |

The existing [Pi Web companion](../rex-pi-web.mjs), [macOS supervisor](../macos/), and [native bridge](../native-bridge/) keep their existing paths for compatibility.

## Refresh portable copies

Run `python3 scripts/sync-from-live.py` from the repository root to preview changes. Add `--apply` to update the copies. Full shell profiles, Pi settings, session files, service configuration, and credentials are not copied.

## Use the terminal renderer changes

The three renderer folders contain exact before/after fragments for the **Homebrew Pi 1.11.0** bundle. They are local patches rather than Pi extensions. Back up the original bundle. Use `scripts/apply-renderer.py FEATURE CHUNK` to check a match, then add `--apply` to write it. Apply in this order: `pi-code-boxes`, `pi-lean-highlighting`, `pi-mixed-codeblocks`. To undo them, use `--revert --apply` in reverse order. Restart Pi after a change. A Pi upgrade needs a new set of compatible fragments.

## Install the portable integrations

- For the name and status extensions, copy their `.ts` files to Pi's `extensions` directory. The tool-highlighting extension replaces the local `minimal-mode.ts` if you already use it; review the diff first. Run `/reload` after copying.
- For the theme, copy both JSON files to Pi's `themes` directory and select `github-contrast-light/github-contrast-dark` in Pi's theme settings.
- For agent widgets, merge the example keys into the subagent extension's settings; do not replace the whole file.
- For Bash startup, compare the included snippets with your own Bash config. They are not complete shell profiles.

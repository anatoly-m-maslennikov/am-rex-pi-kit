# Rex auto-continue by Pi session name

Native Rex/Pi resume takes priority. This fallback only runs when Rex opens an interactive login shell. It requires a single-pane tab with a name that exactly matches one primary Pi session. It opens that session in its original working directory. It skips duplicates and chats it finds open in another Rex pane.

Copy the two scripts to `~/.config/rex/scripts/`. At the end of your Bash login profile or the login-only portion of your Zsh startup file, add:

```sh
if [[ $- == *i* && -n ${REX_BLOCK:-} ]]; then
  source "$HOME/.config/rex/scripts/pi-auto-continue.sh"
fi
```

For Zsh, put that snippet inside `if [[ -o login ]]; then … fi`, or source it from `.zlogin`. Set `REX_PI_NO_AUTO_CONTINUE=1` before opening a shell to opt out. The fallback does not replace Pi Web's separate ownership checks.

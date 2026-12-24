# Sourced by interactive login shells. Native Rex resume takes precedence.
if [[ $- == *i* && -n ${REX_BLOCK:-} && -z ${REX_PI_NO_AUTO_CONTINUE:-} && -z ${_rex_pi_checked:-} ]]; then
  _rex_pi_checked=1
  if command -v pi >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    if { IFS= read -r _rex_pi_cwd && IFS= read -r _rex_pi_file; } < <(
      python3 "${XDG_CONFIG_HOME:-$HOME/.config}/rex/scripts/rex-pi-by-tab.py" "$$"
    ); then
      if cd -- "$_rex_pi_cwd"; then
        exec pi --session "$_rex_pi_file"
      fi
    fi
    unset _rex_pi_cwd _rex_pi_file
  fi
fi

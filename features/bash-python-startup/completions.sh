#!/usr/bin/env bash

# COMLETIONS
COMPLETION_DIR=$HOMEBREW_PREFIX/etc/bash_completion.d
source "$COMPLETION_DIR/asdf"
source "$COMPLETION_DIR/bat"
source "$COMPLETION_DIR/brew"
source "$COMPLETION_DIR/chezmoi"
source "$COMPLETION_DIR/git-prompt.sh"
source "$COMPLETION_DIR/git-completion.bash"
source "$COMPLETION_DIR/npm"
# source "$COMPLETION_DIR/python"
source "$COMPLETION_DIR/uv"
source "$COMPLETION_DIR/zoxide"

eval "$(chezmoi completion bash)"
if command -v python3 >/dev/null 2>&1 && _pip_completion=$(python3 -m pip completion --bash 2>/dev/null); then
  eval "$_pip_completion"
fi
unset _pip_completion
if [[ -r "$COMPLETION_DIR/pipx" ]]; then
  source "$COMPLETION_DIR/pipx"
fi
if command -v python3 >/dev/null 2>&1; then
  alias pip='python3 -m pip'
fi

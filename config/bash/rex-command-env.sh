#!/usr/bin/env bash

# Rex supports Kitty graphics, but Superfile doesn't recognize TERM_PROGRAM=rex.
# Override it only for the Superfile process, not the shell.
spf() {
  if [[ ${TERM_PROGRAM:-} == rex ]]; then
    TERM_PROGRAM=kitty command spf "$@"
  else
    command spf "$@"
  fi
}

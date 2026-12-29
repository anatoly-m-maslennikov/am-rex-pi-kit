# Pi Readline word case

Native Pi shortcuts for changing case from the cursor to the end of the current word, or for the next word if the cursor is between words:

| Shortcut | Action |
|---|---|
| Option+U | Uppercase |
| Option+L | Lowercase |
| Option+C | Capitalize |

The cursor moves to the end of the changed word. Option+R is not bound. In Rex, use the Option key configured as **Send Alt**.

The kit installer already installs this extension. To use it standalone, run `pi install "$PWD/readline-word-case"` from the kit repository root instead. Do not install both copies. Run `/reload` when idle after installation. Tested on Pi 1.12.0; incompatible editors are left unchanged.

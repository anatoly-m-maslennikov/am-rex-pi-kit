import { CustomEditor, type EditorFactory, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { matchesKey } from "@earendil-works/pi-tui";

type Change = "upper" | "lower" | "capitalize";
const bindings = [["alt+u", "upper"], ["alt+l", "lower"], ["alt+c", "capitalize"]] as const;

export function changeWordCase(line: string, column: number, change: Change) {
  const match = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/u.exec(line.slice(column));
  if (!match) return undefined;
  const start = column + match.index;
  const word = match[0];
  const [first, ...rest] = word;
  const updated = change === "upper" ? word.toUpperCase()
    : change === "lower" ? word.toLowerCase()
    : first.toUpperCase() + rest.join("").toLowerCase();
  return { line: line.slice(0, start) + updated + line.slice(start + word.length), column: start + updated.length };
}

type WordEditor = Pick<CustomEditor, "getCursor" | "getLines" | "setText" | "getExpandedText" | "getText"> & {
  state: { cursorLine: number };
  setCursorCol(column: number): void;
};

export default function (pi: ExtensionAPI) {
  let ours: EditorFactory | undefined;
  pi.on("session_start", (_event, ctx) => {
    if (!ctx.hasUI || ctx.mode !== "tui") return;
    const previous = ctx.ui.getEditorComponent();
    if (ours && previous === ours) return;
    ours = (tui, theme, keys) => {
      const editor = previous?.(tui, theme, keys) ?? new CustomEditor(tui, theme, keys);
      // SAFETY: Pi's native editor has these cursor internals; the runtime guard below skips incompatible editors.
      const native = editor as unknown as WordEditor;
      if (typeof native.getCursor !== "function" || typeof native.getLines !== "function"
        || typeof native.setCursorCol !== "function" || typeof native.state?.cursorLine !== "number") return editor;
      const originalInput = editor.handleInput.bind(editor);
      editor.handleInput = (data) => {
        const binding = bindings.find(([key]) => matchesKey(data, key));
        if (!binding) return originalInput(data);
        const { line, col } = native.getCursor();
        const lines = native.getLines();
        const changed = changeWordCase(lines[line] ?? "", col, binding[1]);
        if (!changed) return;
        if (changed.line !== lines[line]) {
          // Replacing the text would otherwise drop the editor's collapsed paste markers.
          if (native.getExpandedText() !== native.getText()) {
            ctx.ui.notify("Expand pasted text before changing word case.", "info");
            return;
          }
          lines[line] = changed.line;
          native.setText(lines.join("\n"));
        }
        native.state.cursorLine = line;
        native.setCursorCol(changed.column);
        tui.requestRender();
      };
      return editor;
    };
    ctx.ui.setEditorComponent(ours);
  });
}

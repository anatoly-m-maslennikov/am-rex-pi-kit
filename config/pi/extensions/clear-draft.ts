import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerShortcut("ctrl+l", {
    description: "Clear the input draft without exiting Pi",
    handler: (ctx) => ctx.ui.setEditorText(""),
  });
}

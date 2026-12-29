import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerShortcut("alt+e", {
    description: "Pick thinking effort for the current model",
    handler: async (ctx) => {
      const model = ctx.model;
      if (!model) {
        ctx.ui.notify("Select a model first.", "info");
        return;
      }
      const levels = getSupportedThinkingLevels(model);
      if (levels.length <= 1) {
        ctx.ui.notify("This model has no adjustable thinking effort.", "info");
        return;
      }
      const current = pi.getThinkingLevel();
      const choices = new Map(levels.map((level) => [level === current ? `${level} (current)` : level, level]));
      const choice = await ctx.ui.select("Thinking effort", [...choices.keys()]);
      const level = choice === undefined ? undefined : choices.get(choice);
      if (level === undefined || level === current) return;
      if (ctx.model?.id !== model.id || ctx.model.provider !== model.provider) {
        ctx.ui.notify("The model changed. Open the effort picker again.", "info");
        return;
      }
      pi.setThinkingLevel(level);
    },
  });
}

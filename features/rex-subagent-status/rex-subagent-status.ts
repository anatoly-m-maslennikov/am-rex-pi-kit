import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function rexSubagentStatus(pi: ExtensionAPI) {
  if (!process.env.REX_BLOCK || !process.stdin.isTTY || !process.stdout.isTTY) return;

  const active = new Set<string>();
  let enabled = false;
  function report() {
    // A separate OSC 7501 record preserves Pi's own root status and dialogs.
    const message = `${active.size} active subagent${active.size === 1 ? "" : "s"}`;
    const state = active.size ? `working:app=pi:msg=${Buffer.from(message).toString("base64")}` : "clear";
    process.stdout.write(`\x1b]7501;id=pi-subagents:state=${state}\x1b\\`);
  }
  function idOf(info: unknown): string | undefined {
    if (info && typeof info === "object" && "id" in info && typeof info.id === "string") return info.id;
  }
  function start(info: unknown) {
    if (!enabled) return;
    const id = idOf(info);
    if (!id || active.has(id)) return;
    active.add(id);
    report();
  }
  function end(info: unknown) {
    const id = idOf(info);
    if (enabled && id && active.delete(id)) report();
  }
  function reset() {
    active.clear();
    if (enabled) report();
  }

  pi.on("session_start", (_event, ctx) => {
    enabled = ctx.hasUI && ctx.mode === "tui";
    reset();
  });
  pi.on("session_shutdown", () => { reset(); enabled = false; });
  pi.events.on("subagents:created", (info) => {
    if (info && typeof info === "object" && "isBackground" in info && info.isBackground === true) start(info);
  });
  pi.events.on("subagents:started", start);
  pi.events.on("subagents:completed", end);
  pi.events.on("subagents:failed", end);
  pi.events.on("subagents:disposed", reset);
}

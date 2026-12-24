import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const pane = process.env.REX_BLOCK ?? "";
  if (!pane || !process.stdin.isTTY || !process.stdout.isTTY) return;

  async function sync(name: string | undefined) {
    if (!name?.trim() || /[\x00-\x1f\x7f]/.test(name)) return;
    try {
      // Resolve the pane every time: Rex tabs can be moved to other sessions.
      const result = await pi.exec("rex", ["--autostart=false", "block", "inspect", "-s", pane, pane, "--json"], { timeout: 2_000 });
      if (result.code !== 0) return;
      const { block, session_id } = JSON.parse(result.stdout);
      if (block?.block_id !== pane || !block.window_id || !session_id) return;
      // SDK sessions (e.g. Pi Web) can inherit REX_BLOCK from their host tab.
      // Only a Pi process actually in the foreground owns that tab's label.
      const processInfo = await pi.exec("rex", ["--autostart=false", "block", "call", "-s", session_id, "-b", pane, "process"], { timeout: 2_000 });
      if (processInfo.code !== 0) return;
      const { foreground, child } = JSON.parse(processInfo.stdout);
      if (foreground?.pid !== process.pid) {
        // For an exec-launched Pi, Rex can report the login process-group
        // leader instead of the Pi process. Accept only our direct login
        // parent in this pane, and only if Pi still belongs to that group.
        if (foreground?.pid !== process.ppid || child?.pid !== process.ppid || foreground.path !== "/usr/bin/login") return;
        const group = await pi.exec("/bin/ps", ["-o", "pgid=", "-p", String(process.pid)], { timeout: 1_000 });
        if (group.code !== 0 || Number(group.stdout.trim()) !== foreground.pid) return;
      }
      await pi.exec("rex", ["--autostart=false", "window", "rename", "-s", session_id, block.window_id, "--", name], { timeout: 2_000 });
    } catch {
      // A disconnected or closed Rex pane must not interfere with Pi.
    }
  }

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode === "tui") await sync(pi.getSessionName());
  });
  pi.on("session_info_changed", async (event, ctx) => {
    if (ctx.mode === "tui") await sync(event.name);
  });
}

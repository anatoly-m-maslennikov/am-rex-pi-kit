import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

type Snapshot = {
	id: string;
	objective: string;
	status: string;
	lastProgress?: string;
	blocker?: { reason?: string; resumeWhen?: string };
	tokensUsed?: number;
	tokenBudget?: number | null;
};

type TimelineEntry = { at: string; label: string; detail?: string };

const STATUS: Record<string, string> = {
	active: "Active",
	paused: "Paused",
	blocked: "Blocked",
	budget_limited: "Budget reached",
	complete: "Achieved",
};

function plain(value: unknown): string {
	return typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim() : "";
}

function snapshot(value: unknown): Snapshot | undefined {
	if (!value || typeof value !== "object") return undefined;
	const goal = value as Partial<Snapshot>;
	if (typeof goal.id !== "string" || typeof goal.objective !== "string" || typeof goal.status !== "string") return undefined;
	return goal as Snapshot;
}

function makeTimeline(branch: ReturnType<ExtensionContext["sessionManager"]["getBranch"]>) {
	let current: Snapshot | undefined;
	let entries: TimelineEntry[] = [];
	let cleared = false;
	let progress = "";
	for (const entry of branch) {
		if (entry.type !== "custom" || entry.customType !== "pi-goal" || !entry.data || typeof entry.data !== "object") continue;
		const saved = (entry.data as { goal?: unknown }).goal;
		if (saved === null && current && !cleared) {
			entries.push({ at: entry.timestamp, label: "Cleared" });
			cleared = true;
			continue;
		}
		const next = snapshot(saved);
		if (!next) continue;
		const newGoal = current?.id !== next.id;
		if (newGoal) { entries = []; progress = ""; }
		if (newGoal || current?.status !== next.status || cleared) {
			const label = next.status === "active" ? (newGoal ? "Started" : "Resumed") : (STATUS[next.status] ?? "Status changed");
			const detail = next.status === "blocked" ? plain(next.blocker?.reason) : undefined;
			entries.push({ at: entry.timestamp, label, detail });
		}
		const note = plain(next.lastProgress);
		if (note && note !== progress) {
			entries.push({ at: entry.timestamp, label: "Progress", detail: note });
			progress = note;
		}
		current = next;
		cleared = false;
	}
	return { current, entries, cleared };
}

export default function (pi: ExtensionAPI) {
	if (!process.stdin.isTTY || !process.stdout.isTTY) return;
	let open = false;
	async function show(ctx: ExtensionContext) {
		if (!ctx.hasUI || ctx.mode !== "tui" || open) return;
		const { current, entries, cleared } = makeTimeline(ctx.sessionManager.getBranch());
		if (!current) { ctx.ui.notify("No goal history on this branch.", "info"); return; }
		open = true;
		try {
			await ctx.ui.custom<void>((tui, theme, _keys, done) => {
				let offset = Number.POSITIVE_INFINITY;
				let lastOffset = 0;
				let maxOffset = 0;
				let page = 1;
				return {
					render(width: number) {
						if (width < 24 || tui.terminal.rows < 10) {
							return [truncateToWidth("Goal timeline · Esc", width)];
						}
						const inner = Math.max(1, width - 4);
						const border = (text: string) => theme.bg("customMessageBg", theme.fg("borderMuted", text));
						const row = (text: string) => {
							const fit = truncateToWidth(text, inner);
							return theme.bg("customMessageBg", `│ ${fit}${" ".repeat(Math.max(0, inner - visibleWidth(fit)))} │`);
						};
						const timeline = entries.flatMap(({ at, label, detail }) => {
							const date = new Date(at);
							const stamp = Number.isNaN(date.valueOf()) ? "—" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
							return [row(`${theme.fg("muted", stamp)}  ${theme.fg("accent", label)}`),
								...(detail ? wrapTextWithAnsi(detail, inner).map((line) => row(theme.fg("text", line))) : [])];
						});
						page = Math.max(1, Math.min(16, tui.terminal.rows - 11));
						maxOffset = Math.max(0, timeline.length - page);
						lastOffset = Math.min(Math.max(0, offset), maxOffset);
						const status = cleared ? "Cleared" : (STATUS[current.status] ?? "Unknown");
						const tokens = current.tokensUsed?.toLocaleString() ?? "—";
						const budget = typeof current.tokenBudget === "number" ? ` / ${current.tokenBudget.toLocaleString()}` : "";
						return [border(`╭${"─".repeat(Math.max(0, width - 2))}╮`), row(theme.bold("Goal timeline")),
							row(theme.fg("text", plain(current.objective))), row(theme.fg("muted", `${status} · ${tokens}${budget} tokens`)), row(""),
							...timeline.slice(lastOffset, lastOffset + page), row(theme.fg("dim", "↑/↓ Scroll · PgUp/PgDn · Esc Close")),
							border(`╰${"─".repeat(Math.max(0, width - 2))}╯`)];
					},
					handleInput(key: string) {
						if (matchesKey(key, "escape") || matchesKey(key, "alt+g")) done();
						else if (matchesKey(key, "up")) offset = lastOffset - 1;
						else if (matchesKey(key, "down")) offset = lastOffset + 1;
						else if (matchesKey(key, "pageUp")) offset = lastOffset - page;
						else if (matchesKey(key, "pageDown")) offset = lastOffset + page;
						else return;
						tui.requestRender();
					},
					invalidate() {},
				};
			}, { overlay: true, overlayOptions: { width: "85%", margin: 1 } });
		} finally {
			open = false;
		}
	}
	pi.registerCommand("goal-timeline", { description: "Show the current branch's saved goal timeline", handler: (_args, ctx) => show(ctx) });
	pi.registerShortcut("alt+g", { description: "Show goal timeline", handler: show });
}

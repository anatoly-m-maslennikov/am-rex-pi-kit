/**
 * Minimal Mode Example - Demonstrates a "minimal" tool display mode
 *
 * This extension overrides built-in tools to provide custom rendering:
 * - Collapsed mode: Only shows the tool call (command/path), no output
 * - Expanded mode: Shows full output like the built-in renderers
 *
 * This demonstrates how a "minimal mode" could work, where ctrl+o cycles through:
 * - Standard: Shows truncated output (current default)
 * - Expanded: Shows full output (current expanded)
 * - Minimal: Shows only tool call, no output (this extension's collapsed mode)
 *
 * Usage:
 *   pi -e ./minimal-mode.ts
 *
 * Then use ctrl+o to toggle between minimal (collapsed) and full (expanded) views.
 */

import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import {
	createBashToolDefinition,
	createEditToolDefinition,
	createFindToolDefinition,
	createGrepToolDefinition,
	createLsToolDefinition,
	createReadToolDefinition,
	createWriteToolDefinition,
	formatReadLineRange,
	highlightCode,
} from "@earendil-works/pi-coding-agent";
import { type Color, colorToRgb, foregroundAnsi, indexedColor, mixColors, rgbColor, Text } from "@earendil-works/pi-tui";
import { homedir } from "os";

/**
 * Shorten a path by replacing home directory with ~
 */
function shortenPath(path: string): string {
	const home = homedir();
	if (path.startsWith(home)) {
		return `~${path.slice(home.length)}`;
	}
	return path;
}

function createBuiltInTools(cwd: string) {
	return {
		read: createReadToolDefinition(cwd),
		bash: createBashToolDefinition(cwd),
		edit: createEditToolDefinition(cwd),
		write: createWriteToolDefinition(cwd),
		find: createFindToolDefinition(cwd),
		grep: createGrepToolDefinition(cwd),
		ls: createLsToolDefinition(cwd),
	};
}

function highlightShellCommand(command: string): string {
	const shell = (text: string) => highlightCode(text, "bash").join("\n");
	const python = (text: string) => highlightCode(text, "python").join("\n");
	const launcher = /^(?:uv[ \t]+run[ \t]+)?python(?:3(?:\.\d+)?)?[ \t]+/.exec(command);
	if (!launcher) return shell(command);

	const args = command.slice(launcher[0].length);
	// Split only literal, recognizable forms. The preview never evaluates shell syntax.
	const inline = /^(?:(?:-u|-B|-I|-S)[ \t]+)*-c[ \t]+(?:'([^']*)'|"((?:[^"\\]|\\[\s\S])*)")(?=[ \t\n;&|]|$)/.exec(args);
	if (inline) {
		const code = inline[1] ?? inline[2] ?? "";
		const end = launcher[0].length + inline[0].length - 1;
		return shell(command.slice(0, end - code.length)) + python(code) + shell(command.slice(end));
	}

	const lines = command.split("\n");
	const header = args.split("\n", 1)[0];
	const heredoc = /^(?:[^"'<>;&|\\]|'[^']*'|"(?:[^"\\]|\\.)*")*<<(-?)[ \t]*(?:'([A-Za-z_][\w]*)'|"([A-Za-z_][\w]*)"|([A-Za-z_][\w]*))[ \t]*(?:#.*)?$/.exec(header);
	if (!heredoc) return shell(command);
	const delimiter = heredoc[2] ?? heredoc[3] ?? heredoc[4];
	const end = lines.findIndex((line, index) => index > 0 &&
		(heredoc[1] ? line.replace(/^\t+/, "") : line) === delimiter);
	if (end < 2) return shell(command);
	return [shell(lines[0]), python(lines.slice(1, end).join("\n")), shell(lines.slice(end).join("\n"))].join("\n");
}

function luminance(color: Color): number {
	const { r, g, b } = colorToRgb(color);
	const linear = (value: number) => {
		const channel = value / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function muteWarmAndGreen(color: Color, appearance: Theme["appearance"]): Color {
	const { r, g, b } = colorToRgb(color);
	const max = Math.max(r, g, b);
	const spread = max - Math.min(r, g, b);
	if (spread < 18) return color;
	const hue = (60 * (max === r ? (g - b) / spread : max === g ? 2 + (b - r) / spread : 4 + (r - g) / spread) + 360) % 360;
	const dark = appearance === "dark";
	if (hue < 18 || hue >= 345) return dark ? rgbColor(172, 139, 141) : rgbColor(128, 91, 96);
	if (hue < 62) return dark ? rgbColor(163, 151, 126) : rgbColor(117, 99, 72);
	if (hue < 169) return dark ? rgbColor(136, 158, 141) : rgbColor(81, 107, 87);
	return color;
}

function softenToolSyntax(highlighted: string, theme: Theme): string {
	const background = theme.colors.toolSuccessBg;
	const bgLum = luminance(background);
	const contrast = (color: Color) => {
		const fgLum = luminance(color);
		return (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);
	};
	const mode = theme.getColorMode();
	const base = foregroundAnsi(theme.colors.toolOutput, mode);
	const palette = new Map<string, string>();
	const colored = highlighted.replace(/\x1b\[([0-9;:]*)m/g, (sequence, params: string) => {
		const cached = palette.get(sequence);
		if (cached) return cached;
		if (params.includes(":") && !/^(?:38|48|58):[25]:/.test(params)) return sequence;
		const normalized = params.replace(/^((?:38|48|58):2):[^:]*:(?=\d+:\d+:\d+$)/, "$1:").replaceAll(":", ";");
		const codes = (normalized || "0").split(";").map(Number);
		const out: string[] = [];
		for (let i = 0; i < codes.length; i++) {
			const code = codes[i];
			let original: Color | undefined;
			if (code === 0 || code === 39) {
				out.push((code === 0 ? "\x1b[0m" : "") + base);
				continue;
			}
			if (code === 38 && codes[i + 1] === 2 && i + 4 < codes.length) {
				original = rgbColor(codes[i + 2], codes[i + 3], codes[i + 4]);
				i += 4;
			} else if (code === 38 && codes[i + 1] === 5 && i + 2 < codes.length) {
				original = indexedColor(codes[i + 2]);
				i += 2;
			} else if (code >= 30 && code <= 37) {
				original = indexedColor(code - 30);
			} else if (code >= 90 && code <= 97) {
				original = indexedColor(code - 82);
			} else {
				// Preserve non-foreground styling and keep compound background color parameters intact.
				const size = (code === 48 || code === 58) && codes[i + 1] === 2 ? 5 : (code === 48 || code === 58) && codes[i + 1] === 5 ? 3 : 1;
				out.push(`\x1b[${codes.slice(i, i + size).join(";")}m`);
				i += size - 1;
				continue;
			}
			const token = muteWarmAndGreen(original, theme.appearance);
			const target = Math.max(4.5, Math.min(5.4, 1 + (contrast(token) - 1) * 0.7));
			let low = 0;
			let high = 1;
			// Move each color toward the card background, not toward a common gray.
			for (let step = 0; step < 8; step++) {
				const amount = (low + high) / 2;
				if (contrast(mixColors(token, background, amount, "srgb")) >= target) low = amount;
				else high = amount;
			}
			out.push(foregroundAnsi(mixColors(token, background, low, "srgb"), mode));
		}
		const ansi = out.join("");
		palette.set(sequence, ansi);
		return ansi;
	});
	return base + colored + "\x1b[39m";
}

export default function (pi: ExtensionAPI) {
	const tools = createBuiltInTools(process.cwd());

	// =========================================================================
	// Read Tool
	// =========================================================================
	pi.registerTool({
		...tools.read,

		renderCall(args, theme, _context) {
			const path = shortenPath(args.path || "");
			let pathDisplay = theme.fg("toolOutput", path || "...");

			const lineRange = formatReadLineRange(args.offset, args.limit);
			if (lineRange) {
				pathDisplay += theme.fg("toolOutput", lineRange);
			}

			return new Text(`${theme.fg("toolTitle", "read")} ${pathDisplay}`, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			// Minimal mode: show nothing in collapsed state
			if (!expanded) {
				return new Text("", 0, 0);
			}

			// Expanded mode: show full output
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			const lines = textContent.text.split("\n");
			const output = lines.map((line) => theme.fg("toolOutput", line)).join("\n");
			return new Text(`\n${output}`, 0, 0);
		},
	});

	// =========================================================================
	// Bash Tool
	// =========================================================================
	pi.registerTool({
		...tools.bash,

		renderCall(args, theme, _context) {
			const command = args.command || "...";
			const timeout = args.timeout as number | undefined;
			const timeoutSuffix = timeout ? theme.fg("toolOutput", ` (timeout ${timeout}s)`) : "";

			const highlighted = args.command ? softenToolSyntax(highlightShellCommand(command), theme) : theme.fg("toolOutput", command);
			return new Text(theme.fg("toolOutput", "$ ") + highlighted + timeoutSuffix, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			// Minimal mode: show nothing in collapsed state
			if (!expanded) {
				return new Text("", 0, 0);
			}

			// Expanded mode: show full output
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			const output = textContent.text
				.trim()
				.split("\n")
				.map((line) => theme.fg("toolOutput", line))
				.join("\n");

			if (!output) {
				return new Text("", 0, 0);
			}

			return new Text(`\n${softenToolSyntax(output, theme)}`, 0, 0);
		},
	});

	// =========================================================================
	// Write Tool
	// =========================================================================
	pi.registerTool({
		...tools.write,

		renderCall(args, theme, _context) {
			const path = shortenPath(args.path || "");
			const pathDisplay = theme.fg("toolOutput", path || "...");
			const lineCount = args.content ? args.content.split("\n").length : 0;
			const lineInfo = lineCount > 0 ? theme.fg("muted", ` (${lineCount} lines)`) : "";

			return new Text(`${theme.fg("toolTitle", "write")} ${pathDisplay}${lineInfo}`, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			// Minimal mode: show nothing (file was written)
			if (!expanded) {
				return new Text("", 0, 0);
			}

			// Expanded mode: show error if any
			if (result.content.some((c) => c.type === "text" && c.text)) {
				const textContent = result.content.find((c) => c.type === "text");
				if (textContent?.type === "text" && textContent.text) {
					return new Text(`\n${softenToolSyntax(theme.fg("error", textContent.text), theme)}`, 0, 0);
				}
			}

			return new Text("", 0, 0);
		},
	});

	// =========================================================================
	// Edit Tool
	// =========================================================================
	pi.registerTool({
		...tools.edit,
		renderShell: "default",

		renderCall(args, theme, _context) {
			const path = shortenPath(args.path || "");
			const pathDisplay = theme.fg("toolOutput", path || "...");

			return new Text(`${theme.fg("toolTitle", "edit")} ${pathDisplay}`, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			// Minimal mode: show nothing in collapsed state
			if (!expanded) {
				return new Text("", 0, 0);
			}

			// Expanded mode: show diff or error
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			// For errors, show the error message
			const text = textContent.text;
			if (text.includes("Error") || text.includes("error")) {
				return new Text(`\n${softenToolSyntax(theme.fg("error", text), theme)}`, 0, 0);
			}

			// Otherwise show the text (would be nice to show actual diff here)
			return new Text(`\n${theme.fg("toolOutput", text)}`, 0, 0);
		},
	});

	// =========================================================================
	// Find Tool
	// =========================================================================
	pi.registerTool({
		...tools.find,

		renderCall(args, theme, _context) {
			const pattern = args.pattern || "";
			const path = shortenPath(args.path || ".");
			const limit = args.limit;

			let text = `${theme.fg("toolTitle", "find")} ${theme.fg("toolOutput", pattern)}`;
			text += theme.fg("toolOutput", ` in ${path}`);
			if (limit !== undefined) {
				text += theme.fg("toolOutput", ` (limit ${limit})`);
			}

			return new Text(text, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			if (!expanded) {
				// Minimal: just show count
				const textContent = result.content.find((c) => c.type === "text");
				if (textContent?.type === "text") {
					const count = textContent.text.trim().split("\n").filter(Boolean).length;
					if (count > 0) {
						return new Text(theme.fg("muted", ` → ${count} files`), 0, 0);
					}
				}
				return new Text("", 0, 0);
			}

			// Expanded: show full results
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			const output = textContent.text
				.trim()
				.split("\n")
				.map((line) => theme.fg("toolOutput", line))
				.join("\n");

			return new Text(`\n${output}`, 0, 0);
		},
	});

	// =========================================================================
	// Grep Tool
	// =========================================================================
	pi.registerTool({
		...tools.grep,

		renderCall(args, theme, _context) {
			const pattern = args.pattern || "";
			const path = shortenPath(args.path || ".");
			const glob = args.glob;
			const limit = args.limit;

			let text = `${theme.fg("toolTitle", "grep")} ${theme.fg("toolOutput", `/${pattern}/`)}`;
			text += theme.fg("toolOutput", ` in ${path}`);
			if (glob) {
				text += theme.fg("toolOutput", ` (${glob})`);
			}
			if (limit !== undefined) {
				text += theme.fg("toolOutput", ` limit ${limit}`);
			}

			return new Text(text, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			if (!expanded) {
				// Minimal: just show match count
				const textContent = result.content.find((c) => c.type === "text");
				if (textContent?.type === "text") {
					const count = textContent.text.trim().split("\n").filter(Boolean).length;
					if (count > 0) {
						return new Text(theme.fg("muted", ` → ${count} matches`), 0, 0);
					}
				}
				return new Text("", 0, 0);
			}

			// Expanded: show full results
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			const output = textContent.text
				.trim()
				.split("\n")
				.map((line) => theme.fg("toolOutput", line))
				.join("\n");

			return new Text(`\n${output}`, 0, 0);
		},
	});

	// =========================================================================
	// Ls Tool
	// =========================================================================
	pi.registerTool({
		...tools.ls,

		renderCall(args, theme, _context) {
			const path = shortenPath(args.path || ".");
			const limit = args.limit;

			let text = `${theme.fg("toolTitle", "ls")} ${theme.fg("toolOutput", path)}`;
			if (limit !== undefined) {
				text += theme.fg("toolOutput", ` (limit ${limit})`);
			}

			return new Text(text, 0, 0);
		},

		renderResult(result, { expanded }, theme, _context) {
			if (!expanded) {
				// Minimal: just show entry count
				const textContent = result.content.find((c) => c.type === "text");
				if (textContent?.type === "text") {
					const count = textContent.text.trim().split("\n").filter(Boolean).length;
					if (count > 0) {
						return new Text(theme.fg("muted", ` → ${count} entries`), 0, 0);
					}
				}
				return new Text("", 0, 0);
			}

			// Expanded: show full listing
			const textContent = result.content.find((c) => c.type === "text");
			if (!textContent || textContent.type !== "text") {
				return new Text("", 0, 0);
			}

			const output = textContent.text
				.trim()
				.split("\n")
				.map((line) => theme.fg("toolOutput", line))
				.join("\n");

			return new Text(`\n${output}`, 0, 0);
		},
	});
}

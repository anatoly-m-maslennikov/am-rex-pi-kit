type MarkdownTransformContext = { timestamp?: string; availableWidth: number };
type TranscriptRenderer = {
  registerMarkdownTransformer(
    transform: (markdown: string, context: MarkdownTransformContext) => string,
    options: { messageTypes: ("user" | "assistant")[] },
  ): void;
};

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const calendar = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function formatTranscriptTimestamp(timestamp: string, now = new Date()): string | undefined {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return undefined;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const time = clock.format(date);
  return date < startOfToday ? `${calendar.format(date)} · ${time}` : time;
}

export default function (pi: TranscriptRenderer) {
  pi.registerMarkdownTransformer((markdown, { timestamp, availableWidth }) => {
    if (!timestamp || !markdown.trim()) return markdown;
    const label = formatTranscriptTimestamp(timestamp);
    if (!label) return markdown;
    // Leave room for the scrollbar. Nonbreaking spaces avoid a Markdown code block.
    const rightInset = 4;
    const padding = "\u00a0".repeat(Math.max(0, availableWidth - rightInset - Array.from(label).length));
    return `${padding}*${label}*\n\n${markdown}`;
  }, { messageTypes: ["user", "assistant"] });
}

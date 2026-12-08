const MAX_OUTPUT_CHARS = 12000;

interface NetworkCall {
  url?: string;
  method?: string;
  status?: number;
}

// Shape written by apps/extension: `t` is milliseconds since capture start;
// console errors and network calls are attached under `response`, either on
// the user action they followed or on a standalone "console"/"network" event.
interface ContextEvent {
  type: string;
  t?: number;
  url?: string;
  tag?: string;
  text?: string;
  aria?: string;
  selector?: string;
  label?: string;
  value?: string;
  response?: { consoleErrors?: unknown; networkCalls?: unknown };
  [key: string]: unknown;
}

function formatTimestamp(ms: number): string {
  return `[${(ms / 1000).toFixed(1)}s]`;
}

function formatErrors(event: ContextEvent, prefix: string): string[] {
  const lines: string[] = [];
  const { consoleErrors, networkCalls } = event.response ?? {};

  if (Array.isArray(consoleErrors)) {
    for (const message of consoleErrors) {
      lines.push(`${prefix} Console error: ${String(message)}`);
    }
  }

  if (Array.isArray(networkCalls)) {
    for (const call of networkCalls as NetworkCall[]) {
      if (!call || typeof call.status !== "number") continue;
      // status 0 means the request never got a response (network failure)
      if (call.status !== 0 && call.status < 400) continue;
      const outcome = call.status === 0 ? "request failed" : String(call.status);
      lines.push(`${prefix} Network error: ${call.method ?? "GET"} ${call.url ?? ""} → ${outcome}`);
    }
  }

  return lines;
}

function formatAction(event: ContextEvent, prefix: string): string | null {
  switch (event.type) {
    case "page-start":
      return `${prefix} Page loaded: ${event.url ?? "unknown"}`;

    case "navigate":
      return `${prefix} Navigated to: ${event.url ?? "unknown"}`;

    case "click": {
      const target = event.aria || event.text || event.selector || "element";
      const tag = event.tag ? ` (${event.tag})` : "";
      return `${prefix} Clicked: "${target}"${tag}`;
    }

    case "input": {
      const label = event.label || event.selector || "field";
      const val = event.value ? ` = "${event.value}"` : "";
      return `${prefix} Input: "${label}"${val}`;
    }

    default:
      return null;
  }
}

export function condenseContext(raw: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "";
  }

  // Handle both array format and {events: [...]} format
  let events: ContextEvent[];
  if (Array.isArray(parsed)) {
    events = parsed;
  } else if (parsed && typeof parsed === "object" && "events" in parsed && Array.isArray((parsed as { events: unknown }).events)) {
    events = (parsed as { events: ContextEvent[] }).events;
  } else {
    return "";
  }

  const lines: string[] = [];
  let totalChars = 0;

  for (const event of events) {
    if (!event || typeof event !== "object" || !event.type) continue;

    // Skip screenshot data; scrolls get no line of their own but may carry errors
    if (event.type === "screenshot") continue;

    const prefix = formatTimestamp(event.t ?? 0);
    const action = event.type === "scroll" ? null : formatAction(event, prefix);
    const eventLines = [...(action ? [action] : []), ...formatErrors(event, prefix)];

    for (const line of eventLines) {
      if (totalChars + line.length > MAX_OUTPUT_CHARS) return lines.join("\n");
      lines.push(line);
      totalChars += line.length + 1; // +1 for newline
    }
  }

  return lines.join("\n");
}

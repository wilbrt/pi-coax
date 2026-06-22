import type { PivotToolResult } from "./state.js";

export type RawToolResultLike = {
  toolCallId?: unknown;
  id?: unknown;
  toolName?: unknown;
  name?: unknown;
  input?: unknown;
  content?: unknown;
  details?: unknown;
  output?: unknown;
  result?: unknown;
  error?: unknown;
  isError?: unknown;
};

const DEFAULT_MAX_SUMMARY_CHARS = 500;
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b([A-Za-z0-9_]*?(?:api[_-]?key|token|secret|password|passwd|pwd|auth|credential)[A-Za-z0-9_]*?)\s*[:=]\s*([^\s,;\]}]+)/gi, "$1=[REDACTED]"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]"],
  [/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, "[REDACTED_GITHUB_TOKEN]"],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED_API_KEY]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]"],
];

export function summarizeToolResult(event: RawToolResultLike): PivotToolResult {
  return {
    toolCallId: firstString(event.toolCallId, event.id, "unknown-call"),
    toolName: firstString(event.toolName, event.name, "unknown-tool"),
    inputSummary: summarizeUnknown(event.input),
    outputSummary: summarizeUnknown(event.error ?? event.content ?? event.output ?? event.result ?? event.details),
    isError: event.isError === true,
  };
}

export function summarizeUnknown(value: unknown, maxChars = DEFAULT_MAX_SUMMARY_CHARS): string {
  return truncate(redactSecrets(toSummaryString(value)), maxChars);
}

export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text);
}

export function truncate(text: string, maxChars = DEFAULT_MAX_SUMMARY_CHARS): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.length > 0) return value;
  }
  return "";
}

function toSummaryString(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return normalizeWhitespace(value);
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);

  if (Array.isArray(value)) {
    const textContent = value
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const record = item as Record<string, unknown>;
          if (typeof record.text === "string") return record.text;
          if (typeof record.content === "string") return record.content;
        }
        return undefined;
      })
      .filter((item): item is string => Boolean(item))
      .join("\n");
    if (textContent) return normalizeWhitespace(textContent);
  }

  try {
    return normalizeWhitespace(JSON.stringify(value));
  } catch {
    return normalizeWhitespace(String(value));
  }
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { mkdir, appendFile } from "node:fs/promises";
import { join } from "node:path";

const EVENTS = [
  "before_agent_start",
  "agent_start",
  "turn_start",
  "tool_call",
  "tool_result",
  "tool_execution_end",
  "turn_end",
  "agent_end",
  "session_shutdown",
];

export default function lifecycleSpike(pi: ExtensionAPI) {
  let cwd = process.cwd();

  for (const name of EVENTS) {
    pi.on(name, async (event, ctx) => {
      cwd = typeof ctx?.cwd === "string" ? ctx.cwd : cwd;
      await log(cwd, {
        event: name,
        ts: Date.now(),
        turnIndex: typeof event?.turnIndex === "number" ? event.turnIndex : undefined,
        toolName: typeof event?.toolName === "string" ? event.toolName : undefined,
        toolCallId: typeof event?.toolCallId === "string" ? event.toolCallId : undefined,
        isError: typeof event?.isError === "boolean" ? event.isError : undefined,
        hasMessage: Boolean(event?.message),
        toolResultCount: Array.isArray(event?.toolResults) ? event.toolResults.length : undefined,
        messageCount: Array.isArray(event?.messages) ? event.messages.length : undefined,
      });
    });
  }
}

async function log(cwd: string, event: Record<string, unknown>) {
  const dir = join(cwd, ".pi", "pivot-traces");
  await mkdir(dir, { recursive: true });
  await appendFile(join(dir, "lifecycle-spike.jsonl"), `${JSON.stringify(event)}\n`, "utf8");
}

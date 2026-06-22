import { mkdir, appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { PivotRunState, PivotRunStats } from "./state.js";
import { getConfigDirName } from "./config.js";

export type PivotTraceEvent =
  | { type: "run_started"; promptHash: string; runId: string; contextFileCount: number; availableTools: string[]; promptGuidelineCount: number }
  | { type: "plan_observed"; observed: boolean; text?: string }
  | { type: "tool_result"; tool: string; isError: boolean }
  | { type: "inspect_injected"; afterToolRound: number }
  | { type: "evolve_injected"; failures: number }
  | { type: "verify_injected" }
  | { type: "run_completed"; stats: PivotRunStats };

export async function initializeTrace(state: PivotRunState, cwd: string, configDirName = getConfigDirName()): Promise<void> {
  const traceDir = join(cwd, configDirName, "pivot-traces");
  await mkdir(traceDir, { recursive: true });
  state.tracePath = join(traceDir, `${formatTimestamp(state.startedAt)}-${state.runId}.jsonl`);
  await writeTraceEvent(state, {
    type: "run_started",
    promptHash: hashText(state.originalPrompt),
    runId: state.runId,
    contextFileCount: state.contextFilePaths.length,
    availableTools: state.availableToolNames,
    promptGuidelineCount: state.promptGuidelineCount,
  });
}

export async function writeTraceEvent(state: PivotRunState, event: PivotTraceEvent): Promise<void> {
  if (!state.tracePath) return;
  const line = JSON.stringify({ ts: Date.now(), ...event }) + "\n";
  await appendFile(state.tracePath, line, "utf8");
}

export async function flushTrace(state: PivotRunState, stats: PivotRunStats): Promise<void> {
  await writeTraceEvent(state, { type: "run_completed", stats });
}

export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[:.]/g, "-");
}

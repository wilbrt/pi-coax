import { mkdir, appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { PivotFailure, PivotRunState, PivotRunStats, PivotToolResult } from "./state.js";
import { getConfigDirName } from "./config.js";

export type PivotTraceEvent =
  | { type: "run_started"; promptHash: string; runId: string; contextFileCount: number; availableTools: string[]; promptGuidelineCount: number }
  | { type: "plan_observed"; observed: boolean; text?: string }
  | (TraceToolResult & { type: "tool_result" })
  | { type: "inspect_injected"; afterToolRound: number; turnCount: number }
  | { type: "evolve_injected"; failures: number; failureDetails: TraceFailure[]; turnCount: number }
  | { type: "verify_injected"; afterToolRound: number; turnCount: number }
  | { type: "run_completed"; stats: PivotRunStats };

export type TraceToolResult = {
  toolCallId: string;
  tool: string;
  isError: boolean;
  inputSummary: string;
  outputSummary: string;
  pendingTurnIndex: number;
  activeInjectedStage?: string;
};

export type TraceFailure = TraceToolResult & {
  failureSummary: string;
};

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

export function toTraceToolResult(state: PivotRunState, result: PivotToolResult): TraceToolResult {
  return {
    toolCallId: result.toolCallId,
    tool: result.toolName,
    isError: result.isError,
    inputSummary: result.inputSummary,
    outputSummary: result.outputSummary,
    pendingTurnIndex: state.turns.length,
    activeInjectedStage: state.activeInjectedStage,
  };
}

export function toTraceFailure(state: PivotRunState, failure: PivotFailure): TraceFailure {
  return {
    toolCallId: failure.toolCallId,
    tool: failure.toolName,
    isError: failure.isError,
    inputSummary: failure.inputSummary,
    outputSummary: failure.outputSummary,
    pendingTurnIndex: Math.max(0, state.turns.length - 1),
    activeInjectedStage: state.activeInjectedStage,
    failureSummary: failure.failureSummary,
  };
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

import { summarizeToolResult, type RawToolResultLike } from "./result-utils.js";

export type PivotPhase = "idle" | "executing" | "verifying" | "complete";

export type PivotInjectedStage = "inspect" | "evolve" | "verify";

export type PivotToolResult = {
  toolCallId: string;
  toolName: string;
  inputSummary: string;
  outputSummary: string;
  isError: boolean;
};

export type PivotFailure = PivotToolResult & {
  failureSummary: string;
};

export type PivotTurnRecord = {
  turnIndex: number;
  assistantText: string;
  toolResults: PivotToolResult[];
  countedAsToolRound: boolean;
  injectedStage?: PivotInjectedStage;
};

export type PivotRunState = {
  phase: PivotPhase;

  originalPrompt: string;
  originalSystemPrompt: string;
  contextFilePaths: string[];
  availableToolNames: string[];
  promptGuidelineCount: number;

  planObserved: boolean;
  planText?: string;

  turns: PivotTurnRecord[];
  toolRounds: number;
  roundsSinceInspect: number;

  pendingFailures: PivotFailure[];
  inspectCount: number;
  evolveCount: number;
  toolErrorCount: number;

  verificationQueued: boolean;
  verificationCompleted: boolean;

  startedAt: number;
  runId: string;
  tracePath?: string;

  pendingToolResults: PivotToolResult[];
  queuedIntervention?: PivotInjectedStage;
  activeInjectedStage?: PivotInjectedStage;
};

export type PivotRunStats = {
  toolRounds: number;
  turnCount: number;
  totalToolCalls: number;
  inspectCount: number;
  evolveCount: number;
  toolErrorCount: number;
  planObserved: boolean;
  verificationQueued: boolean;
  verificationCompleted: boolean;
  finalPhase: PivotPhase;
  durationMs: number;
  maxEvolvesReached?: boolean;
};

export type PivotConfigForScheduling = {
  inspectEveryToolRounds: number;
  maxEvolves: number;
};

export type Intervention = {
  stage: "inspect" | "evolve";
  failures?: PivotFailure[];
};

type BeforeAgentStartEventLike = {
  prompt?: unknown;
  systemPrompt?: unknown;
  systemPromptOptions?: {
    contextFiles?: Array<{ path?: unknown }>;
  };
};

export function createRunState(event: BeforeAgentStartEventLike, now = Date.now()): PivotRunState {
  return {
    phase: "executing",
    originalPrompt: typeof event.prompt === "string" ? event.prompt : stringifyCompact(event.prompt),
    originalSystemPrompt: typeof event.systemPrompt === "string" ? event.systemPrompt : "",
    contextFilePaths: extractContextFilePaths(event.systemPromptOptions),
    availableToolNames: extractToolNames(event.systemPromptOptions),
    promptGuidelineCount: extractPromptGuidelineCount(event.systemPromptOptions),
    planObserved: false,
    turns: [],
    toolRounds: 0,
    roundsSinceInspect: 0,
    pendingFailures: [],
    inspectCount: 0,
    evolveCount: 0,
    toolErrorCount: 0,
    verificationQueued: false,
    verificationCompleted: false,
    startedAt: now,
    runId: makeRunId(now),
    pendingToolResults: [],
  };
}

export function extractContextFilePaths(options: BeforeAgentStartEventLike["systemPromptOptions"]): string[] {
  return (options?.contextFiles ?? [])
    .map((file) => (typeof file.path === "string" ? file.path : undefined))
    .filter((path): path is string => Boolean(path));
}

export function extractToolNames(options: unknown): string[] {
  if (!options || typeof options !== "object") return [];
  const selectedTools = (options as { selectedTools?: unknown }).selectedTools;
  if (!Array.isArray(selectedTools)) return [];
  return selectedTools
    .map((tool) => {
      if (typeof tool === "string") return tool;
      if (tool && typeof tool === "object" && typeof (tool as { name?: unknown }).name === "string") return (tool as { name: string }).name;
      return undefined;
    })
    .filter((tool): tool is string => Boolean(tool));
}

export function extractPromptGuidelineCount(options: unknown): number {
  if (!options || typeof options !== "object") return 0;
  const guidelines = (options as { promptGuidelines?: unknown }).promptGuidelines;
  return Array.isArray(guidelines) ? guidelines.length : 0;
}

export function recordToolResult(
  state: PivotRunState,
  event: RawToolResultLike,
  options: { captureFailure?: boolean; captureEmptyResult?: boolean } = { captureFailure: true, captureEmptyResult: false },
): PivotToolResult {
  const result = summarizeToolResult(event);
  state.pendingToolResults.push(result);

  if (result.isError) {
    state.toolErrorCount += 1;
    if (options.captureFailure !== false) {
      state.pendingFailures.push({
        ...result,
        failureSummary: formatFailureSummary(result),
      });
    }
    return result;
  }

  if (options.captureEmptyResult === true && isEmptyToolResult(result)) {
    state.pendingFailures.push({
      ...result,
      failureSummary: formatFailureSummary(result),
    });
  }

  return result;
}

export function recordTurn(
  state: PivotRunState,
  event: { turnIndex?: unknown; message?: unknown; toolResults?: unknown },
): PivotTurnRecord {
  const fallbackToolResults = normalizeTurnToolResults(event.toolResults);
  const toolResults = state.pendingToolResults.length > 0 ? state.pendingToolResults : fallbackToolResults;
  const turn: PivotTurnRecord = {
    turnIndex: typeof event.turnIndex === "number" ? event.turnIndex : state.turns.length,
    assistantText: extractAssistantText(event.message),
    toolResults,
    countedAsToolRound: toolResults.length > 0,
    injectedStage: state.activeInjectedStage,
  };

  state.turns.push(turn);
  state.pendingToolResults = [];
  state.activeInjectedStage = undefined;
  return turn;
}

export function capturePlanIfPresent(state: PivotRunState, message: unknown): boolean {
  if (state.turns.length > 1 || state.planObserved) return state.planObserved;
  const text = extractAssistantText(message);
  const plan = extractPlanText(text);
  if (plan) {
    state.planObserved = true;
    state.planText = plan;
  }
  return state.planObserved;
}

export function extractPlanText(text: string): string | undefined {
  const match = /<plan>([\s\S]*?)<\/plan>/i.exec(text);
  const plan = match?.[1]?.trim();
  return plan ? plan : undefined;
}

export function handleCompletedTurn(state: PivotRunState, config: PivotConfigForScheduling): Intervention | undefined {
  const latest = latestTurn(state);
  if (!latest) return undefined;

  if (latest.toolResults.length > 0) {
    state.toolRounds += 1;
    state.roundsSinceInspect += 1;
  }

  if (state.pendingFailures.length > 0 && state.evolveCount < config.maxEvolves) {
    const failures = state.pendingFailures.slice();
    state.evolveCount += 1;
    state.roundsSinceInspect = 0;
    state.pendingFailures = [];
    state.queuedIntervention = "evolve";
    return { stage: "evolve", failures };
  }

  if (state.pendingFailures.length > 0 && state.evolveCount >= config.maxEvolves) {
    state.pendingFailures = [];
  }

  if (state.phase === "executing" && state.roundsSinceInspect >= config.inspectEveryToolRounds) {
    state.inspectCount += 1;
    state.roundsSinceInspect = 0;
    state.queuedIntervention = "inspect";
    return { stage: "inspect" };
  }

  return undefined;
}

export function markInjectedTurnStarting(state: PivotRunState, stage: PivotInjectedStage): void {
  state.activeInjectedStage = stage;
  state.queuedIntervention = undefined;
}

export function latestTurn(state: PivotRunState): PivotTurnRecord | undefined {
  return state.turns[state.turns.length - 1];
}

export function getStats(state: PivotRunState, config?: { maxEvolves?: number }, now = Date.now()): PivotRunStats {
  return {
    toolRounds: state.toolRounds,
    turnCount: state.turns.length,
    totalToolCalls: state.turns.reduce((sum, turn) => sum + turn.toolResults.length, 0) + state.pendingToolResults.length,
    inspectCount: state.inspectCount,
    evolveCount: state.evolveCount,
    toolErrorCount: state.toolErrorCount,
    planObserved: state.planObserved,
    verificationQueued: state.verificationQueued,
    verificationCompleted: state.verificationCompleted,
    finalPhase: state.phase,
    durationMs: Math.max(0, now - state.startedAt),
    maxEvolvesReached: typeof config?.maxEvolves === "number" ? state.evolveCount >= config.maxEvolves : undefined,
  };
}

export function formatFailureSummary(result: PivotToolResult): string {
  const output = result.outputSummary || "empty tool result";
  return `${result.toolName}(${result.toolCallId}): ${output}`;
}

function isEmptyToolResult(result: PivotToolResult): boolean {
  return result.outputSummary.trim().length === 0;
}

export function extractAssistantText(message: unknown): string {
  if (typeof message === "string") return message;
  if (!message || typeof message !== "object") return "";

  const record = message as Record<string, unknown>;
  for (const key of ["text", "content", "assistantText", "message"]) {
    const value = record[key];
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return stringifyContentArray(value);
  }

  return "";
}

function stringifyContentArray(content: unknown[]): string {
  return content
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        if (typeof record.text === "string") return record.text;
        if (typeof record.content === "string") return record.content;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function normalizeTurnToolResults(value: unknown): PivotToolResult[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => summarizeToolResult(item as RawToolResultLike));
}

function makeRunId(now: number): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${now.toString(36)}-${random}`;
}

function stringifyCompact(value: unknown): string {
  try {
    return JSON.stringify(value)?.slice(0, 1000) ?? "";
  } catch {
    return String(value);
  }
}

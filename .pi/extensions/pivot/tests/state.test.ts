import test from "node:test";
import assert from "node:assert/strict";
import { capturePlanIfPresent, createRunState, extractContextFilePaths, extractPlanText, getStats, recordToolResult, recordTurn } from "../state.js";

test("creates run state from before_agent_start event", () => {
  const state = createRunState({
    prompt: "implement pivot",
    systemPrompt: "system",
    systemPromptOptions: { contextFiles: [{ path: "AGENTS.md" }, { path: 42 }] },
  }, 1234);

  assert.equal(state.phase, "executing");
  assert.equal(state.originalPrompt, "implement pivot");
  assert.equal(state.originalSystemPrompt, "system");
  assert.deepEqual(state.contextFilePaths, ["AGENTS.md"]);
});

test("extracts context file paths defensively", () => {
  assert.deepEqual(extractContextFilePaths({ contextFiles: [{ path: "a" }, {}, { path: "b" }] }), ["a", "b"]);
});

test("extracts first plan block", () => {
  assert.equal(extractPlanText("hello <plan>do it</plan> bye"), "do it");
  assert.equal(extractPlanText("<PLAN> spaced </PLAN>"), "spaced");
  assert.equal(extractPlanText("no tags"), undefined);
});

test("captures plan only from first assistant turn", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  recordTurn(state, { turnIndex: 0, message: "<plan>first</plan>" });
  assert.equal(capturePlanIfPresent(state, "<plan>first</plan>"), true);
  assert.equal(state.planText, "first");

  recordTurn(state, { turnIndex: 1, message: "<plan>second</plan>" });
  capturePlanIfPresent(state, "<plan>second</plan>");
  assert.equal(state.planText, "first");
});

test("records tool results without retaining full output", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  const result = recordToolResult(state, {
    toolCallId: "1",
    toolName: "read",
    input: { path: "secret.txt" },
    content: "a".repeat(2000),
    isError: false,
  });

  assert.equal(result.outputSummary.length, 500);
  const turn = recordTurn(state, { turnIndex: 0, message: "done" });
  assert.equal(turn.toolResults.length, 1);
  assert.equal(turn.countedAsToolRound, true);
});

test("stats reflect run counters", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  state.toolRounds = 2;
  state.inspectCount = 1;
  state.evolveCount = 1;
  state.toolErrorCount = 3;
  state.planObserved = true;
  state.verificationCompleted = true;
  recordToolResult(state, { toolCallId: "call-1", toolName: "bash", content: "ok", isError: false });
  recordTurn(state, { turnIndex: 0, message: "done" });

  assert.deepEqual(getStats(state, { maxEvolves: 1 }, 123), {
    toolRounds: 2,
    turnCount: 1,
    totalToolCalls: 1,
    inspectCount: 1,
    evolveCount: 1,
    toolErrorCount: 3,
    planObserved: true,
    verificationQueued: false,
    verificationCompleted: true,
    finalPhase: "executing",
    durationMs: 122,
    maxEvolvesReached: true,
  });
});

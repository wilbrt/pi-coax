import test from "node:test";
import assert from "node:assert/strict";
import { createRunState, handleCompletedTurn, recordToolResult, recordTurn } from "../state.js";

const config = { inspectEveryToolRounds: 3, maxEvolves: 3 };

function addTurn(
  state: ReturnType<typeof createRunState>,
  toolResults: Array<{ isError?: boolean; toolName?: string; emptyResult?: boolean }> = [],
  options: { captureEmptyResult?: boolean } = {},
) {
  for (const [i, result] of toolResults.entries()) {
    recordToolResult(
      state,
      {
        toolCallId: `call-${state.turns.length}-${i}`,
        toolName: result.toolName ?? "bash",
        content: result.emptyResult ? "" : result.isError ? "failed" : "ok",
        isError: result.isError === true,
      },
      options,
    );
  }
  recordTurn(state, { turnIndex: state.turns.length, message: "assistant" });
  return handleCompletedTurn(state, config);
}

test("three successful tool rounds trigger one inspect", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  assert.equal(addTurn(state, [{ }])?.stage, undefined);
  assert.equal(addTurn(state, [{ }])?.stage, undefined);
  assert.equal(addTurn(state, [{ }])?.stage, "inspect");
  assert.equal(state.toolRounds, 3);
  assert.equal(state.inspectCount, 1);
  assert.equal(state.roundsSinceInspect, 0);
});

test("turns without tools do not increment tool rounds", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  addTurn(state, []);
  addTurn(state, []);
  assert.equal(state.toolRounds, 0);
  assert.equal(state.roundsSinceInspect, 0);
  assert.equal(state.inspectCount, 0);
});

test("parallel tools count as one round", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  addTurn(state, [{ }, { }, { }]);
  assert.equal(state.toolRounds, 1);
  assert.equal(state.roundsSinceInspect, 1);
});

test("tool failure triggers evolve and supersedes inspect", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  addTurn(state, [{ }]);
  addTurn(state, [{ }]);
  const intervention = addTurn(state, [{ isError: true }]);
  assert.equal(intervention?.stage, "evolve");
  assert.equal(state.evolveCount, 1);
  assert.equal(state.inspectCount, 0);
  assert.equal(state.roundsSinceInspect, 0);
});

test("parallel failures produce one evolve intervention", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  const intervention = addTurn(state, [{ isError: true }, { isError: true }, { isError: true }]);
  assert.equal(intervention?.stage, "evolve");
  assert.equal(intervention?.failures?.length, 3);
  assert.equal(state.evolveCount, 1);
  assert.equal(state.toolErrorCount, 3);
});

test("empty result detection can trigger evolve without counting a tool error", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  const intervention = addTurn(state, [{ emptyResult: true }], { captureEmptyResult: true });
  assert.equal(intervention?.stage, "evolve");
  assert.equal(intervention?.failures?.[0]?.failureSummary, "bash(call-0-0): empty tool result");
  assert.equal(state.evolveCount, 1);
  assert.equal(state.toolErrorCount, 0);
});

test("empty result detection is opt-in", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  assert.equal(addTurn(state, [{ emptyResult: true }])?.stage, undefined);
  assert.equal(state.evolveCount, 0);
});

test("evolve cap stops fourth automatic evolve", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  assert.equal(addTurn(state, [{ isError: true }])?.stage, "evolve");
  assert.equal(addTurn(state, [{ isError: true }])?.stage, "evolve");
  assert.equal(addTurn(state, [{ isError: true }])?.stage, "evolve");
  assert.equal(addTurn(state, [{ isError: true }])?.stage, undefined);
  assert.equal(state.evolveCount, 3);
});

test("inspect resumes three rounds after evolve", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  assert.equal(addTurn(state, [{ isError: true }])?.stage, "evolve");
  assert.equal(addTurn(state, [{ }])?.stage, undefined);
  assert.equal(addTurn(state, [{ }])?.stage, undefined);
  assert.equal(addTurn(state, [{ }])?.stage, "inspect");
});

test("inspect is disabled while verifying but evolve remains enabled", () => {
  const state = createRunState({ prompt: "x", systemPrompt: "s" }, 1);
  state.phase = "verifying";
  addTurn(state, [{ }]);
  addTurn(state, [{ }]);
  assert.equal(addTurn(state, [{ }])?.stage, undefined);
  assert.equal(state.inspectCount, 0);
  assert.equal(addTurn(state, [{ isError: true }])?.stage, "evolve");
});

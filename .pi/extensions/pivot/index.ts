import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { loadPivotConfig, type PivotConfig, DEFAULT_PIVOT_CONFIG } from "./config.js";
import { registerPivotCommands } from "./commands.js";
import { renderEvolvePrompt, renderInspectPrompt, renderPlanPrompt, renderVerifyPrompt } from "./prompts.js";
import { recordToolResult, recordTurn, capturePlanIfPresent, createRunState, getStats, handleCompletedTurn, markInjectedTurnStarting, type PivotInjectedStage, type PivotRunState } from "./state.js";
import { flushTrace, initializeTrace, toTraceFailure, toTraceToolResult, writeTraceEvent } from "./trace.js";

export default function pivot(pi: ExtensionAPI) {
  let state: PivotRunState | undefined;
  let config: PivotConfig = { ...DEFAULT_PIVOT_CONFIG, failureDetection: { ...DEFAULT_PIVOT_CONFIG.failureDetection } };
  let cwd = process.cwd();

  registerPivotCommands(pi, {
    getState: () => state,
    getConfig: () => config,
    setConfig: (next) => {
      config = next;
    },
    getCwd: () => cwd,
  });

  pi.on("session_start", async (_event, ctx) => {
    cwd = typeof ctx?.cwd === "string" ? ctx.cwd : process.cwd();
    config = await loadConfigSafely(cwd);
  });

  pi.on("before_agent_start", async (event, ctx) => {
    cwd = typeof ctx?.cwd === "string" ? ctx.cwd : cwd;
    if (!config.enabled) return;

    if (!state || state.phase === "idle" || state.phase === "complete") {
      state = createRunState(event);
      if (config.writeTrace) await initializeTrace(state, cwd);

      return {
        message: {
          customType: "pivot-plan",
          content: renderPlanPrompt(),
          display: config.showInjectedMessages,
        },
      };
    }

    // Follow-up/steer continuations, including VERIFY, should not receive PLAN again.
    return;
  });

  pi.on("tool_result", async (event) => {
    if (!config.enabled || !state || state.phase === "complete") return;

    const result = recordToolResult(state, event, {
      captureFailure: config.failureDetection.toolErrors,
      captureEmptyResult: config.failureDetection.emptyResults,
    });
    if (config.writeTrace) {
      await writeTraceEvent(state, { type: "tool_result", ...toTraceToolResult(state, result) });
    }
  });

  pi.on("turn_start", async () => {
    if (!state?.queuedIntervention) return;
    markInjectedTurnStarting(state, state.queuedIntervention);
  });

  pi.on("turn_end", async (event) => {
    if (!config.enabled || !state || state.phase === "complete") return;

    const turn = recordTurn(state, event);
    const hadPlanBefore = state.planObserved;
    capturePlanIfPresent(state, event.message);
    if (!hadPlanBefore && state.turns.length === 1 && config.writeTrace) {
      await writeTraceEvent(state, {
        type: "plan_observed",
        observed: state.planObserved,
        text: state.planText,
      });
    }

    const intervention = handleCompletedTurn(state, config);
    if (!intervention) return;

    if (intervention.stage === "evolve") {
      sendPivotMessage(pi, "evolve", renderEvolvePrompt(intervention.failures ?? []), config);
      if (config.writeTrace) {
        const currentState = state;
        const failures = intervention.failures ?? [];
        await writeTraceEvent(currentState, {
          type: "evolve_injected",
          failures: failures.length,
          failureDetails: failures.map((failure) => toTraceFailure(currentState, failure)),
          turnCount: currentState.turns.length,
        });
      }
      return;
    }

    sendPivotMessage(pi, "inspect", renderInspectPrompt({ planObserved: state.planObserved }), config);
    if (config.writeTrace) await writeTraceEvent(state, { type: "inspect_injected", afterToolRound: state.toolRounds, turnCount: state.turns.length });
  });

  pi.on("agent_end", async () => {
    if (!config.enabled || !state) return;

    if (state.phase === "executing" && !state.verificationQueued) {
      state.phase = "verifying";
      state.verificationQueued = true;
      state.queuedIntervention = "verify";

      pi.sendMessage(
        {
          customType: "pivot-verify",
          content: renderVerifyPrompt(),
          display: config.showInjectedMessages,
        },
        { deliverAs: "followUp", triggerTurn: true },
      );

      if (config.writeTrace) await writeTraceEvent(state, { type: "verify_injected", afterToolRound: state.toolRounds, turnCount: state.turns.length });
      return;
    }

    if (state.phase === "verifying") {
      state.verificationCompleted = true;
      state.phase = "complete";
      if (config.writeTrace) await flushTrace(state, getStats(state, config));
    }
  });

  pi.on("session_shutdown", async () => {
    if (state && state.phase !== "complete" && config.writeTrace) {
      await flushTrace(state, getStats(state, config));
    }
    state = undefined;
  });
}

function sendPivotMessage(pi: ExtensionAPI, stage: Exclude<PivotInjectedStage, "verify">, content: string, config: PivotConfig): void {
  pi.sendMessage(
    {
      customType: `pivot-${stage}`,
      content,
      display: config.showInjectedMessages,
    },
    { deliverAs: "steer", triggerTurn: true },
  );
}

async function loadConfigSafely(cwd: string): Promise<PivotConfig> {
  try {
    return await loadPivotConfig(cwd);
  } catch (error) {
    console.warn(error instanceof Error ? error.message : String(error));
    return { ...DEFAULT_PIVOT_CONFIG, failureDetection: { ...DEFAULT_PIVOT_CONFIG.failureDetection } };
  }
}

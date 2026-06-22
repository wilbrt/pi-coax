import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PivotConfig } from "./config.js";
import { getConfigDirName } from "./config.js";
import { renderInspectPrompt } from "./prompts.js";
import type { PivotRunState } from "./state.js";
import { getStats } from "./state.js";

type CommandRegistrar = {
  registerCommand?: (name: string, options: { description?: string; handler: (args: string, ctx: unknown) => unknown | Promise<unknown> }) => void;
  sendMessage: (message: { customType: string; content: string; display?: boolean; details?: unknown }, options?: { deliverAs?: "steer" | "followUp" | "nextTurn"; triggerTurn?: boolean }) => void;
};

type CommandDeps = {
  getState: () => PivotRunState | undefined;
  getConfig: () => PivotConfig;
  setConfig: (config: PivotConfig) => void;
  getCwd: () => string;
};

export function registerPivotCommands(pi: CommandRegistrar, deps: CommandDeps): void {
  if (!pi.registerCommand) return;

  pi.registerCommand("pivot-status", {
    description: "Show PIVOT run state and counters",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      const config = deps.getConfig();
      const body = state
        ? [
            `PIVOT: ${config.enabled ? "enabled" : "disabled"}`,
            `phase: ${state.phase}`,
            `runId: ${state.runId}`,
            `planObserved: ${state.planObserved}`,
            `toolRounds: ${state.toolRounds}`,
            `roundsSinceInspect: ${state.roundsSinceInspect}`,
            `inspectCount: ${state.inspectCount}`,
            `evolveCount: ${state.evolveCount}/${config.maxEvolves}`,
            `toolErrorCount: ${state.toolErrorCount}`,
            `verificationQueued: ${state.verificationQueued}`,
            `verificationCompleted: ${state.verificationCompleted}`,
            `trace: ${state.tracePath ?? "not writing"}`,
          ].join("\n")
        : `PIVOT: ${config.enabled ? "enabled" : "disabled"}\nNo active run.`;
      notify(ctx, body);
      return body;
    },
  });

  pi.registerCommand("pivot-trace", {
    description: "Show the current PIVOT trace path and run statistics",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      const body = state
        ? JSON.stringify({ tracePath: state.tracePath, stats: getStats(state) }, null, 2)
        : "No active PIVOT run.";
      notify(ctx, body);
      return body;
    },
  });

  pi.registerCommand("pivot-enable", {
    description: "Enable PIVOT in .pi/pivot.json",
    handler: async (_args, ctx) => {
      const next = { ...deps.getConfig(), enabled: true };
      deps.setConfig(next);
      await saveConfig(deps.getCwd(), next);
      notify(ctx, "PIVOT enabled.");
      return "PIVOT enabled.";
    },
  });

  pi.registerCommand("pivot-disable", {
    description: "Disable PIVOT in .pi/pivot.json",
    handler: async (_args, ctx) => {
      const next = { ...deps.getConfig(), enabled: false };
      deps.setConfig(next);
      await saveConfig(deps.getCwd(), next);
      notify(ctx, "PIVOT disabled.");
      return "PIVOT disabled.";
    },
  });

  pi.registerCommand("pivot-inspect-now", {
    description: "Queue a manual PIVOT INSPECT checkpoint",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      if (!state || state.phase !== "executing") {
        const body = "No executing PIVOT run is available for inspection.";
        notify(ctx, body);
        return body;
      }
      state.inspectCount += 1;
      state.roundsSinceInspect = 0;
      state.queuedIntervention = "inspect";
      pi.sendMessage(
        {
          customType: "pivot-inspect",
          content: renderInspectPrompt({ planObserved: state.planObserved }),
          display: deps.getConfig().showInjectedMessages,
        },
        { deliverAs: "steer", triggerTurn: true },
      );
      const body = "Queued a manual PIVOT inspect checkpoint.";
      notify(ctx, body);
      return body;
    },
  });
}

async function saveConfig(cwd: string, config: PivotConfig): Promise<void> {
  const dir = join(cwd, getConfigDirName());
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "pivot.json"), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function notify(ctx: unknown, body: string): void {
  const ui = typeof ctx === "object" && ctx !== null ? (ctx as { ui?: { notify?: (message: string, level?: string) => void } }).ui : undefined;
  if (ui?.notify) {
    ui.notify(body, "info");
  } else {
    console.log(body);
  }
}

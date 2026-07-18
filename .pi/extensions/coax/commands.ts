import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CoaxConfig } from "./config.js";
import { getConfigDirName } from "./config.js";
import { renderInspectPrompt } from "./prompts.js";
import type { CoaxRunState } from "./state.js";
import { getStats } from "./state.js";

type CommandRegistrar = {
  registerCommand?: (name: string, options: { description?: string; handler: (args: string, ctx: unknown) => unknown | Promise<unknown> }) => void;
  sendMessage: (message: { customType: string; content: string; display?: boolean; details?: unknown }, options?: { deliverAs?: "steer" | "followUp" | "nextTurn"; triggerTurn?: boolean }) => void;
};

type CommandDeps = {
  getState: () => CoaxRunState | undefined;
  getConfig: () => CoaxConfig;
  setConfig: (config: CoaxConfig) => void;
  getCwd: () => string;
};

export function registerCoaxCommands(pi: CommandRegistrar, deps: CommandDeps): void {
  if (!pi.registerCommand) return;

  pi.registerCommand("coax-status", {
    description: "Show COAX run state and counters",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      const config = deps.getConfig();
      const body = state
        ? [
            `COAX: ${config.enabled ? "enabled" : "disabled"}`,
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
        : `COAX: ${config.enabled ? "enabled" : "disabled"}\nNo active run.`;
      notify(ctx, body);
      return body;
    },
  });

  pi.registerCommand("coax-trace", {
    description: "Show the current COAX trace path and run statistics",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      const body = state
        ? JSON.stringify({ tracePath: state.tracePath, stats: getStats(state) }, null, 2)
        : "No active COAX run.";
      notify(ctx, body);
      return body;
    },
  });

  pi.registerCommand("coax-enable", {
    description: "Enable COAX in .pi/coax.json",
    handler: async (_args, ctx) => {
      const next = { ...deps.getConfig(), enabled: true };
      deps.setConfig(next);
      await saveConfig(deps.getCwd(), next);
      notify(ctx, "COAX enabled.");
      return "COAX enabled.";
    },
  });

  pi.registerCommand("coax-disable", {
    description: "Disable COAX in .pi/coax.json",
    handler: async (_args, ctx) => {
      const next = { ...deps.getConfig(), enabled: false };
      deps.setConfig(next);
      await saveConfig(deps.getCwd(), next);
      notify(ctx, "COAX disabled.");
      return "COAX disabled.";
    },
  });

  pi.registerCommand("coax-inspect-now", {
    description: "Queue a manual COAX INSPECT checkpoint",
    handler: async (_args, ctx) => {
      const state = deps.getState();
      if (!state || state.phase !== "executing") {
        const body = "No executing COAX run is available for inspection.";
        notify(ctx, body);
        return body;
      }
      state.inspectCount += 1;
      state.roundsSinceInspect = 0;
      state.queuedIntervention = "inspect";
      pi.sendMessage(
        {
          customType: "coax-inspect",
          content: renderInspectPrompt({ planObserved: state.planObserved }),
          display: deps.getConfig().showInjectedMessages,
        },
        { deliverAs: "steer", triggerTurn: true },
      );
      const body = "Queued a manual COAX inspect checkpoint.";
      notify(ctx, body);
      return body;
    },
  });
}

async function saveConfig(cwd: string, config: CoaxConfig): Promise<void> {
  const dir = join(cwd, getConfigDirName());
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "coax.json"), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function notify(ctx: unknown, body: string): void {
  const ui = typeof ctx === "object" && ctx !== null ? (ctx as { ui?: { notify?: (message: string, level?: string) => void } }).ui : undefined;
  if (ui?.notify) {
    ui.notify(body, "info");
  } else {
    console.log(body);
  }
}

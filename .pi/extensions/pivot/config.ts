import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type PivotConfig = {
  enabled: boolean;
  inspectEveryToolRounds: number;
  maxEvolves: number;
  showInjectedMessages: boolean;
  writeTrace: boolean;
  failureDetection: {
    toolErrors: boolean;
    emptyResults: boolean;
  };
};

export const DEFAULT_PIVOT_CONFIG: PivotConfig = {
  enabled: true,
  inspectEveryToolRounds: 3,
  maxEvolves: 3,
  showInjectedMessages: false,
  writeTrace: true,
  failureDetection: {
    toolErrors: true,
    emptyResults: false,
  },
};

export async function loadPivotConfig(cwd: string, configDirName = getConfigDirName()): Promise<PivotConfig> {
  const configPath = join(cwd, configDirName, "pivot.json");
  try {
    const parsed = JSON.parse(await readFile(configPath, "utf8")) as Partial<PivotConfig>;
    return normalizeConfig(parsed);
  } catch (error) {
    if (isMissingFile(error)) return { ...DEFAULT_PIVOT_CONFIG, failureDetection: { ...DEFAULT_PIVOT_CONFIG.failureDetection } };
    throw new Error(`Failed to read ${configPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function normalizeConfig(input: Partial<PivotConfig> | undefined): PivotConfig {
  const failureInput = (input?.failureDetection ?? {}) as Partial<PivotConfig["failureDetection"]>;
  return {
    enabled: input?.enabled ?? DEFAULT_PIVOT_CONFIG.enabled,
    inspectEveryToolRounds: positiveInteger(input?.inspectEveryToolRounds, DEFAULT_PIVOT_CONFIG.inspectEveryToolRounds),
    maxEvolves: nonNegativeInteger(input?.maxEvolves, DEFAULT_PIVOT_CONFIG.maxEvolves),
    showInjectedMessages: input?.showInjectedMessages ?? DEFAULT_PIVOT_CONFIG.showInjectedMessages,
    writeTrace: input?.writeTrace ?? DEFAULT_PIVOT_CONFIG.writeTrace,
    failureDetection: {
      toolErrors: failureInput.toolErrors ?? DEFAULT_PIVOT_CONFIG.failureDetection.toolErrors,
      emptyResults: failureInput.emptyResults ?? DEFAULT_PIVOT_CONFIG.failureDetection.emptyResults,
    },
  };
}

export function getConfigDirName(): string {
  return process.env.PI_CONFIG_DIR_NAME || ".pi";
}

function positiveInteger(value: unknown, fallback: number): number {
  return Number.isInteger(value) && Number(value) > 0 ? Number(value) : fallback;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : fallback;
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "ENOENT";
}

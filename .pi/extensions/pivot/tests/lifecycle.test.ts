import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import pivot from "../index.js";

type Handler = (event: any, ctx: any) => any | Promise<any>;

type SentMessage = {
  message: { customType: string; content: string; display?: boolean; details?: unknown };
  options?: { deliverAs?: "steer" | "followUp" | "nextTurn"; triggerTurn?: boolean };
};

function createMockPi() {
  const handlers = new Map<string, Handler[]>();
  const sentMessages: SentMessage[] = [];

  const pi = {
    on(event: string, handler: Handler) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    },
    sendMessage(message: SentMessage["message"], options?: SentMessage["options"]) {
      sentMessages.push({ message, options });
    },
    registerCommand() {
      // Command behavior is covered by narrower unit tests and manual command use.
    },
  };

  async function emit(event: string, payload: unknown = {}, ctx: unknown = {}) {
    const results = [];
    for (const handler of handlers.get(event) ?? []) {
      results.push(await handler(payload, ctx));
    }
    return results;
  }

  return { pi, sentMessages, emit };
}

test("lifecycle injects PLAN once and queues VERIFY as a follow-up", async () => {
  const previousConfigDir = process.env.PI_CONFIG_DIR_NAME;
  process.env.PI_CONFIG_DIR_NAME = "dist-test/pivot-lifecycle-config";
  await mkdir(process.env.PI_CONFIG_DIR_NAME, { recursive: true });
  await writeFile(
    `${process.env.PI_CONFIG_DIR_NAME}/pivot.json`,
    JSON.stringify({ enabled: true, writeTrace: false }),
    "utf8",
  );

  try {
    const { pi, sentMessages, emit } = createMockPi();
    pivot(pi);

    await emit("session_start", {}, { cwd: process.cwd() });
    const [startResult] = await emit("before_agent_start", { prompt: "inspect", systemPrompt: "base system" }, { cwd: process.cwd() });

    assert.match(startResult.systemPrompt, /base system/);
    assert.match(startResult.systemPrompt, /PIVOT — PLAN BEFORE ACTION/);

    await emit("agent_end");

    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0]?.message.customType, "pivot-verify");
    assert.equal(sentMessages[0]?.options?.deliverAs, "followUp");
    assert.equal(sentMessages[0]?.options?.triggerTurn, true);
  } finally {
    if (previousConfigDir === undefined) {
      delete process.env.PI_CONFIG_DIR_NAME;
    } else {
      process.env.PI_CONFIG_DIR_NAME = previousConfigDir;
    }
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { redactSecrets, summarizeToolResult, summarizeUnknown, truncate } from "../result-utils.js";

test("redacts common secret patterns", () => {
  const text = "api_key=sk-abc12345678901234567890 token: ghp_abcdefghijklmnopqrstuvwxyz password=hunter2 Bearer abc.def.ghi";
  const redacted = redactSecrets(text);
  assert(!redacted.includes("hunter2"));
  assert(!redacted.includes("ghp_abcdefghijklmnopqrstuvwxyz"));
  assert(!redacted.includes("abc.def.ghi"));
  assert(redacted.includes("[REDACTED"));
});

test("summarizes content arrays and records error flag", () => {
  const result = summarizeToolResult({
    toolCallId: "call-1",
    toolName: "bash",
    input: { command: "npm test" },
    content: [{ type: "text", text: "failed with exit code 1" }],
    isError: true,
  });

  assert.equal(result.toolCallId, "call-1");
  assert.equal(result.toolName, "bash");
  assert.equal(result.isError, true);
  assert.match(result.inputSummary, /npm test/);
  assert.match(result.outputSummary, /failed/);
});

test("truncates long summaries", () => {
  assert.equal(truncate("abcdef", 4), "abc…");
  assert.equal(summarizeUnknown("a".repeat(600)).length, 500);
});

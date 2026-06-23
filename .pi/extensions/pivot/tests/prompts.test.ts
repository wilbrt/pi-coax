import test from "node:test";
import assert from "node:assert/strict";
import { renderEvolvePrompt, renderInspectPrompt, renderPlanPrompt, renderVerifyPrompt } from "../prompts.js";

test("PLAN prompt distinguishes requests from problems and tracks knowns", () => {
  const prompt = renderPlanPrompt();

  assert.match(prompt, /observed request from the actual problem or unmet\s+objective/);
  assert.match(prompt, /Do not treat a requested implementation as the problem without\s+evidence/);
  assert.match(prompt, /knowns and unknowns/);
});

test("INSPECT prompt asks for new knowledge and remaining unknowns", () => {
  const prompt = renderInspectPrompt({ planObserved: true });

  assert.match(prompt, /What do we know now that we did not know at the start/);
  assert.match(prompt, /important unknowns remain/);
});

test("EVOLVE prompt asks for invalidated conjectures", () => {
  const prompt = renderEvolvePrompt([]);

  assert.match(prompt, /assumption, conjecture, or planned step/);
});

test("VERIFY prompt checks objective or problem, not only surface action", () => {
  const prompt = renderVerifyPrompt();

  assert.match(prompt, /addresses the user's objective or problem/);
  assert.match(prompt, /not only the surface requested action/);
});

# PIVOT Extension for Pi

Project-local Pi extension implementing the first prompt-orchestration PIVOT release:

- PLAN: appends a per-run planning instruction before execution.
- INSPECT: injects a steer checkpoint after every configured number of tool-call rounds.
- EVOLVE: injects one steer reflection after objective tool errors, capped per request.
- VERIFY: injects one follow-up final verification pass after primary execution completes.

This implementation intentionally does **not** use `context` or `tool_call` hooks, does not block or rewrite ordinary tool calls, does not parse AGENTS.md independently, and does not use a separate LLM judge.

## Install

Copy the `.pi` directory from this package into a Pi project root:

```bash
cp -R .pi /path/to/project/
```

Pi auto-discovers project-local extensions from `.pi/extensions/*/index.ts` after the project is trusted.

## Configuration

`.pi/pivot.json`:

```json
{
  "enabled": true,
  "inspectEveryToolRounds": 3,
  "maxEvolves": 3,
  "showInjectedMessages": false,
  "writeTrace": true,
  "failureDetection": {
    "toolErrors": true,
    "emptyResults": false
  }
}
```

## Commands

- `/pivot-status` — show active run counters and phase.
- `/pivot-trace` — show trace path and current stats.
- `/pivot-enable` — set `.pi/pivot.json` `enabled` to `true`.
- `/pivot-disable` — set `.pi/pivot.json` `enabled` to `false`.
- `/pivot-inspect-now` — manually queue the same INSPECT prompt used by the scheduler.

## Traces

When enabled, the extension writes one JSONL trace per user request under `.pi/pivot-traces/`. Traces store lightweight metadata and short redacted tool summaries, not full system prompts, context file contents, complete tool output, or private reasoning.

## Tests

This package has no runtime npm dependencies. The tests use Node's built-in test runner and a local type shim so they can run without Pi installed:

```bash
npm test
npm run typecheck
```

## Lifecycle spike

The included `scripts/pivot-lifecycle-spike.ts` is a disposable logging extension for validating event order in a real Pi session, especially follow-up delivery from `agent_end` and verification passes that call tools. Copy it into `.pi/extensions/pivot-lifecycle-spike.ts` temporarily, run the seven lifecycle scenarios, then remove it.

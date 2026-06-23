import type { PivotFailure } from "./state.js";

export function renderPlanPrompt(): string {
  return `PIVOT — PLAN BEFORE ACTION

This is a run-start instruction for the first assistant response to the
current user request only. Do not apply it again during INSPECT, EVOLVE,
VERIFY, or continuation turns.

Before using any tools in that first response, output one explicit plan inside
<plan>...</plan> tags.

The plan must:

1. Restate the user's goal.
2. Identify the requirements and constraints that apply, including
   relevant project instructions already present in your context.
3. If the request is ambiguous, feature-like, or problem-solving oriented,
   briefly distinguish the observed request from the actual problem or unmet
   objective. Do not treat a requested implementation as the problem without
   evidence.
4. List the most important knowns and unknowns, plus the information or
   repository state that must be inspected.
5. State the intended tool or method for each step and what a useful
   result would look like.
6. Identify dependencies between steps.
7. State likely failure modes and reasonable fallback approaches.

After the plan, execute it step by step.

After the initial plan has been emitted once, do not output another
<plan>...</plan> block unless the user explicitly asks for a new XML plan.
For later checkpoints, revise prose only as needed.

During execution, preserve validated work. When evidence invalidates
part of the plan, revise the unsupported remainder rather than
discarding the entire trajectory.`;
}

export function renderInspectPrompt({ planObserved }: { planObserved: boolean }): string {
  const missingPlan = planObserved
    ? ""
    : "\n\nNo recoverable explicit <plan>...</plan> block was observed in the first assistant turn. Treat that as an execution gap during PLAN STATUS and reconstruct the minimum remaining plan now.";

  return `PIVOT — INSPECT CHECKPOINT

Compare the execution so far with:

- your stated plan,
- the original user request,
- the project instructions already present in your context.${missingPlan}

Before your next action, briefly answer:

1. RESULT CHECK
Did the recent tool results provide what the plan expected?
What do we know now that we did not know at the start, and what
important unknowns remain? Identify unsupported assumptions or ignored
evidence.

2. PLAN STATUS
Which planned steps are complete, incomplete, blocked, or no longer
supported?

3. EARLIEST DISCREPANCY
What is the earliest point, if any, where execution stopped following
or supporting the stated plan and constraints?

4. REVISION
Does the remaining plan need to change? If so, revise only the
unsupported remainder. Do not emit a new <plan>...</plan> block for this
checkpoint unless the user explicitly requested a new XML plan.

Preserve validated work, then continue execution.`;
}

export function renderEvolvePrompt(failures: PivotFailure[]): string {
  const failureSummaries = failures
    .slice(0, 3)
    .map((failure, index) => `${index + 1}. ${failure.failureSummary}`)
    .join("\n") || "1. Unknown tool failure.";

  const extra = failures.length > 3 ? `\n...and ${failures.length - 3} additional failure(s) from the same turn.` : "";

  return `PIVOT — EVOLVE AFTER EXECUTION FAILURE

One or more recent tool calls failed.

Observed failures:
${failureSummaries}${extra}

Before continuing:

1. DIAGNOSE
Explain why the attempted approach failed. Identify the earliest
assumption, conjecture, or planned step that is no longer supported.

2. VALIDATED PREFIX
State which completed work remains valid and must be preserved.

3. REVISED SUFFIX
Revise the unsupported remainder of the plan. Do not simply repeat
the same failed action.

4. ALTERNATIVE
Choose a materially different approach where one is available.

5. FALLBACK
If the required information or operation cannot be obtained, state
what partial result can still be completed honestly.

Then execute the revised remainder.`;
}

export function renderVerifyPrompt(): string {
  return `PIVOT — FINAL VERIFY

Before completing this request, perform one final global check.

1. Re-read the original user request and the active project
   instructions.
2. List each requirement relevant to this task.
3. Mark each requirement as:
   - satisfied,
   - unsatisfied, or
   - unknown.
4. For each unsatisfied requirement, fix it now when possible.
5. For each unknown requirement, state what evidence is missing.
6. Confirm that the result addresses the user's objective or problem,
   not only the surface requested action.
7. Confirm that the requested implementation, tests, validation,
   and output format have been completed.
8. Check that a local correction did not break previously validated
   work.

Do not restart the task or broadly rewrite correct work. Correct only
the specific gaps identified by this verification.`;
}

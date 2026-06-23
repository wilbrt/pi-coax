# Integrating “Design in Practice” into PIVOT

Source: Rich Hickey, “Design in Practice” (`https://download.clojure.org/presentations/DesignInPractice.pdf`).

## Relevant ideas

The talk frames design as a visible, repeatable practice that improves understanding before and during development, not as a one-time upfront blueprint. The most relevant ideas for PIVOT are:

- **Design progress is increasing understanding**, not merely checking off artifacts.
- **Write thoughts down** to form, refine, share, resume, validate, and eventually document them.
- **Choose precise words**; naming drift can reveal thinking drift.
- **Maintain a glossary** for shared terms and retire/fix terms when they stop fitting.
- **Use questions deliberately**: “What do you know?”, “What do you need to know?”, “Where are you at?”, “Where are you going?”
- **Separate phases**: Describe, Diagnose, Delimit, Direction, Design, Dev, with explicit Decide points.
- **Do not treat a requested feature as the problem**. Convert feature requests into user objectives, obstacles, and causes.
- **Use explicit decision matrices** for approaches, criteria, tradeoffs, unknowns, and questions.
- **Make backtracking explicit** because changing direction is cheapest during design.

## Fit with current PIVOT

PIVOT already implements a lightweight reasoning scaffold:

- PLAN asks for goal, constraints, inspection targets, methods, dependencies, and failure modes.
- INSPECT asks whether execution still matches the plan and evidence.
- EVOLVE reacts to tool failures by diagnosing and revising the unsupported suffix.
- VERIFY asks for a final requirement check.

This aligns with the talk’s emphasis on written reasoning, reflective inquiry, validated progress, and explicit backtracking. However, current PIVOT is mostly execution-control oriented. It does not yet explicitly help the assistant distinguish symptoms from problems, maintain vocabulary, compare approaches, or capture unknowns as first-class artifacts.

## Integration options

### 1. Prompt-only refinement, low risk

Refine prompts to include Hickey-style reflective inquiry without changing extension mechanics.

Candidate changes:

- PLAN: ask for a short **Describe / Diagnose / Delimit** pass before tool work when the request is ambiguous or feature-like.
- PLAN: ask the assistant to identify whether the user supplied a **symptom, requested solution, or problem statement**.
- INSPECT: ask “What do we know now?” and “What do we still need to know?” explicitly.
- EVOLVE: ask for a falsified assumption or failed conjecture, not just a failed command.
- VERIFY: confirm that the final answer solves the stated problem/objective, not just the initially requested feature.

Pros:

- No new state model.
- Easy to test with prompt snapshot/unit tests.
- Preserves PIVOT’s current architecture.

Cons:

- More prompt text can become heavy.
- The assistant may over-apply design ceremony to simple tasks.

### 2. Add an optional DESIGN mode

Add a config flag such as:

```json
{
  "designInquiry": false
}
```

When enabled, PLAN includes stronger Describe/Diagnose/Delimit/Direction scaffolding and may ask for decision criteria before implementation.

Pros:

- Keeps default PIVOT lightweight.
- Supports larger/ambiguous work without forcing ceremony everywhere.

Cons:

- New configuration and testing surface.
- Need clear activation rules to avoid confusing users.

### 3. Add a design note command

Add a command such as `/pivot-design-note` that queues a non-invasive checkpoint asking the assistant to produce a durable design note:

- Description: observed situation/request, without prematurely naming the problem.
- Problem statement: unmet objective and cause/obstacle.
- Use cases/objectives: what users could accomplish if solved.
- Approaches: options and tradeoffs.
- Unknowns/questions.
- Decision: chosen direction and why.

Pros:

- Makes design effort explicit and user-invoked.
- Avoids changing automatic behavior.
- Matches the talk’s “visible artifacts” theme.

Cons:

- Requires users to know when to invoke it.
- Still prompt-only unless the extension writes files, which would be a larger policy decision.

### 4. Trace design metadata

Extend traces to record lightweight metadata for design checkpoints, e.g. whether PLAN identified unknowns, problem statements, or decision criteria.

Pros:

- Supports later evaluation of PIVOT’s design impact.
- Fits current trace architecture.

Cons:

- Hard to do reliably without parsing assistant output or adding a judge.
- Current project intentionally avoids a separate LLM judge and stores minimal metadata.

## Recommended path

Start with **option 1 plus a small part of option 3**:

1. Keep runtime mechanics unchanged.
2. Add careful prompt refinements that introduce reflective inquiry only where useful.
3. Add a manual `/pivot-design-note` checkpoint only if prompt refinements prove valuable in real sessions.
4. Do not add parsing, scoring, file-writing, or a judge yet.

This preserves PIVOT’s simplicity while adopting the talk’s strongest insight: make thinking visible, precise, revisable, and tied to increasing understanding.

## Candidate prompt adjustments

### PLAN additions

Add lightweight wording such as:

> If the request is ambiguous, feature-like, or problem-solving oriented, briefly distinguish the observed situation/request from the actual problem or unmet objective. Do not treat a requested implementation as the problem without evidence.

> State the most important knowns and unknowns before choosing an approach.

### INSPECT additions

Add:

> What do we know now that we did not know at the start? What important unknowns remain?

### EVOLVE additions

Add:

> Identify the conjecture or assumption invalidated by the failure.

### VERIFY additions

Add:

> Confirm that the result addresses the user objective/problem, not only the surface requested action.

## Open questions

- Should design-oriented scaffolding be always-on or opt-in?
- How much extra prompt text is acceptable before it becomes counterproductive?
- Should PIVOT maintain a glossary, or is that too project-specific for this extension?
- Should design notes be written to files, stored as custom messages, or left in conversation only?
- What examples should be used to test that the design prompts help rather than slow down simple tasks?

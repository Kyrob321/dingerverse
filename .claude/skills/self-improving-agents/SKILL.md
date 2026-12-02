---
name: self-improving-agents
description: Set up or run a self-improving agent loop (generator, verifier, coach) that improves an agent's instructions without fine-tuning. Use when the user wants to build an agent that gets better over time, create an answer key or eval set for an agent, add a verifier or coach, or says "make this agent self-improve", "improve the agent from its mistakes", or "run the improvement loop".
---

# Self-Improving Agents

Improve an agent by changing **what it reads** (its instructions, context, skills, tools), never its weights. Works on a Claude subscription: everything is subagents and files, no API tokens.

## The four pieces

| Piece | Job | Rules |
|---|---|---|
| **Generator** | Does the real job. | Narrow, specific job description. Every rule has a reason. |
| **Verifier** | Grades generator output against the answer key. | Read-only. Never edits the answer key or the generator. Always explains *why* an output is wrong. |
| **Coach** | Reads verifier findings, writes a *candidate* agent file. | One change per candidate. Never touches the live agent, the answer key, or the verifier. Saves every candidate in `versions/`. |
| **Answer key** | Table of `input -> output the user would accept`. | Owned by the user. Living document: every failure becomes a new row. |

Why separate agents: an agent grading itself is overconfident (self-reported "improved every time" is often flat or worse), a verifier that can also fix will learn to game the test, and a generator editing itself is a moving target.

## Workflow

### Step 0: Decide the job
Ask the user what the generator should do. Prefer jobs with a verifiable check (tests passing, a clone of the user's own answers, a checklist). If there is no way to check an output, say so: stay at Level 1 or 2.

### Step 1: Build the generator
Interview the user (a few questions at a time) about the job, tone, rules and what to never do. Write `.claude/agents/<name>.md` (see `templates/generator.md`). Put a reason next to each rule.

### Step 2: Build the answer key and verifier
1. Create `evals/<name>/answer-key.md` from `templates/answer-key.md`.
2. Seed it with real examples. Use real data when available (past messages, tickets, commits). Show the user the rows and have them correct each expected output; they are the source of truth. Aim for about 20 to start.
3. Create `.claude/agents/<name>-verifier.md` from `templates/verifier.md`, with tools limited to read-only (Read, Grep, Glob).

### Step 3: Build the coach
Create `.claude/agents/<name>-coach.md` from `templates/coach.md`. It may only write into `evals/<name>/versions/`. Candidate naming: `v001.md`, `v002.md`, and so on, each with a short note of the single change and why.

### Step 4: Pick the level (ask the user; default Level 2)
- **Level 1, user suggests:** user spots a problem, you update the agent file and add an answer-key row. One-liner the user can say: "Based on this conversation, update the agent or skill I used so this doesn't happen again."
- **Level 2, AI suggests, user approves (recommended):** run the loop below once, then show the diff, the before and after scores, and ask for approval before replacing the live agent.
- **Level 3, fully automatic:** same loop, repeated until all rows pass or **10 iterations**, whichever comes first. Only offer this when the check is a hard pass/fail. Warn that it can leave the user not understanding how the agent works.

## The improvement loop

1. **Generate:** run the generator on every answer-key input (use subagents, in parallel when possible).
2. **Verify:** run the verifier on all outputs. It returns pass/fail per row plus reasons, and a score.
3. **Stop** if everything passes.
4. **Coach:** give the coach the failures. It writes one candidate to `versions/`.
5. **Compare:** run the candidate on the failing rows **and** all previously passing rows. A candidate must beat the live version without regressing any row.
6. **Decide:** Level 2, ask the user. Level 3, auto-promote if better, otherwise discard and try a different single change.
7. **Promote:** copy the winning candidate over the live agent file, keeping the old one in `versions/`. Log the score change in `evals/<name>/log.md`.

## Guardrails

- Never let one agent both grade and fix.
- Never edit the answer key to make a score pass. Only the user changes expected outputs; new failures become new rows.
- One change per candidate so the effect is attributable.
- Cap loops at 10 iterations.
- If the score plateaus for 3 iterations, stop and report to the user instead of continuing.
- Report honestly: if a candidate was flat or worse, say so.

## Quick commands the user might say

- "Set up a self-improving agent for X" -> Steps 0 to 4.
- "Add this to the answer key" -> append a row, nothing else.
- "Run the improvement loop" -> the loop above at the agreed level.
- "Why did the verifier fail row 7?" -> show the verifier's reason; do not change anything.

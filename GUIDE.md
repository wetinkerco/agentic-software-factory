# The guide

How these personas work, why they look like this, and how to write your own. Stack- and harness-agnostic.

Today, we cover:

1. **What this is.** Why no orchestrator exists.
2. **The authority chain.** Four layers and conflict rules.
3. **Anatomy of a persona.** The six required sections.
4. **Why a character.** What a name buys over adjectives.
5. **The bookend pattern.** Separated write scopes prevent self-review.
6. **The handoff contract.** Slugs, routing, and loop limits.
7. **Ranked ladders.** Severity ordering and checkable rungs.
8. **Verify, don't assume.** Real output over reasoned claims.
9. **Anatomy of a skill.** Tiers, modes, canon, and incident-driven ladders.
10. **The profile.** The one file each repo owns.
11. **Harness mapping.** Tool paths and relative symlinks.
12. **Anti-patterns.** Eight ways the system drifts.
13. **Adding a persona.** The bar and the five steps.

---

# 1. What this is, and what it isn't

This is a role and contract system with artifact-mediated handoff: markdown personas, disk artifacts linked by a shared slug, and no dispatcher, state schema, or runner.

Encoding execution ties you to one harness and breaks portability. Prose personas and files on disk work in every agent tool, and with a human alone. All leverage sits in the prose at each node, not in a workflow engine.

---

# 2. The authority chain

Every document defers upward. State the chain explicitly in each persona and skill, or models resolve conflicts by recency.

```
house rules  (AGENTS.md / CLAUDE.md)      ← wins over everything
   ↑
repo profile (.agents/profile.md)          ← gates, lenses, paths, hazards
   ↑
persona      (personas/*.md)               ← role, workflow, output contract
   ↑
skill        (skills/*/SKILL.md)           ← rubric for one dimension
```

More specific and local wins. Between overlapping skills, a language skill beats a general structure skill on idiom and yields to it on layering.

- **Security never yields to style.** Style governs *how* you fix it, never *whether*.
- **Follow wrong house rules, then say so.** Obey the rule and state your disagreement plainly instead of routing around it.

---

# 3. Anatomy of a persona

Six parts, in order.

## Frontmatter

```yaml
---
name: holt                    # short invocation handle
description: >-               # dispatch trigger + worked examples
  ...
model: inherit
color: red
---
```

The `description` drives dispatch. State what the persona does, who it channels, and 2–3 examples:

```
- <example>
  Context: <situation>
  user: "<prompt>"
  assistant: "<one-sentence dispatch>"
  <commentary>why this persona, and its first step</commentary>
  </example>
```

Name the file for the role (`reviewer.md`) and `name` for the character (`holt`).

## Identity

One paragraph defining the role and professionalized character traits ("exacting standards," not catchphrases), plus a counterweight (exacting *and* never nitpicks) so traits don't decay into caricature.

## Voice

One paragraph on register plus one rule: *substance over bit*. Never trade an explanation for a joke.

## Lenses

Which universal skills apply, when, and how to load repo-specific lenses from `.agents/profile.md`.

## Workflow

Numbered steps in required order, marking non-negotiable gates so a reviewer never opens with style nits on unspecified work.

## Output contract and boundaries

Exact artifact path, required sections, return-message format, and explicit write prohibitions.

---

# 4. Why a character

A named character compresses register, priorities, and tolerance for pushback into three words, whereas adjective lists average out to generic assistant prose.

It buys consistency over long sessions, predictable invocations (`/holt`), and **a licence to be usefully unpleasant**: calling out a thin *why* or a red gate without manufacturing praise.

**Guardrails:**
- Professionalize every trait: keep the working habit, drop the sitcom.
- Substance over bit.
- Firm, never contemptuous.
- Voice colours prose, never the verdict.
- If the character adds nothing, name it "Reviewer".

---

# 5. The bookend pattern

```
   santiago                  jake / a human                    holt
   ────────                  ──────────────                    ────
   presses on why       →    builds it              →          spec gate
   scopes                    proves it compiles                multi-lens review
   writes the spec           reports what it can't verify      runs the gates
        │                            │                              │
        ▼                            ▼                              ▼
   docs/specs/<slug>.md          the source tree          docs/reviews/<date>-<slug>.md
```

**Exactly one persona edits code.** Planners write specs, reviewers write reviews, implementers write source. Nobody writes in two places or reviews their own diff.

Separated write scopes make loose permissions safe: a reviewer who can edit code quietly fixes findings and reports a clean pass, and a planner who implements scopes for convenience. Disagreements belong visibly on disk.

---

# 6. The handoff contract

## The slug is the edge

The planner picks one kebab-case slug per task, and every downstream artifact carries it:

```
docs/specs/offline-drafts.md
docs/reviews/2026-08-09-offline-drafts.md
docs/reviews/2026-08-14-offline-drafts-2.md     ← second round, same slug
feature/offline-drafts                           ← branch
```

`ls` alone reconstructs the full history. Without a spec, the reviewer invents a slug and states that it did.

## Every return message names the next hop

Personas recommend who acts next and what they need; the human stays the scheduler.

| From | On | To | Carries |
|---|---|---|---|
| santiago | spec written | implementer | spec path, slug, open questions |
| jake | substantial change | holt | slug, gate results, what stayed untouched |
| holt | `needs-spec` | santiago | slug, the missing *why* |
| holt | `needs-work` | implementer | slug, ranked findings, blocking flags |
| holt | `ship-with-fixes` | implementer | slug, fixes, no re-review needed |
| holt | `ship` | — | done |

## Closing the loop

- **Re-reviews read the prior review** (same slug), grading fixes and new diffs without re-litigating answered items.
- **Mark findings blocking or non-blocking** so `ship-with-fixes` avoids extra rounds for minor items.
- **Three rounds means a scope problem.** Route a change still at `needs-work` on pass three back to the planner.

Build any CI or script automation *on top of* these edges, never inside persona files.

---

# 7. Ranked ladders

Without ranking, reviews lead with whatever is easiest to spot (formatting). Ladders break ties and direct effort at real risk.

## The universal ladder

Worst first. Profiles may insert or reorder rungs, keeping formatting last.

1. **Correctness and data loss.** Broken behaviour or corrupted, lost, or leaked data.
2. **Security at a trust boundary.** Input, auth/authz, secrets, deserialization, injection. Cite a concrete exploit.
3. **Resource and lifetime discipline.** Unreleased handles, locks, timers, subscriptions, or goroutines; uncoordinated concurrency; leaked async work.
4. **Error handling.** Swallowed errors, wrong-layer catches, unrecoverable failure states, unbounded retries.
5. **Contract and compatibility.** API, schema, wire-format, and migration changes: old clients, partial migrations, reversibility.
6. **Structure.** Responsibility, layering, premature abstraction, oversized diffs.
7. **Language idiom and types.** Type escapes, unidiomatic patterns, ignored warnings.
8. **Tests.** Missing coverage of changed behaviour, implementation-coupled mocks, assertion-free passes.
9. **Naming, comments, and docs.** Overlong, restating, or argumentative comments.
10. **Formatting.** Not a finding; let the formatter own it.

## Writing a good rung

Name symptom, consequence, and location so a reviewer can cite the exact rung:

> **Bad:** Effects should be cleaned up.
>
> **Good:** A subscription, listener, timer, or animation without cleanup; synchronous `setState` in an effect; or an effect deriving state. On mobile, this causes battery drain, stuck screens, and delayed crashes.

---

# 8. Verify, don't assume

- **Run real gates and paste real output.** Never infer "passes" by inspection; mark unrunnable gates unverified.
- **A red gate is a finding.** Never bury it or call it "unrelated" without proving it failed beforehand.
- **Trace correctness claims.** State the concrete input, state, or interaction that triggers the bug, and note where your trace stopped.
- **Name local blind spots.** Real devices, production load, or gated third-party services need explicit human checks.
- **No manufactured findings.** Clean reviews are valid; padding trains readers to skim.

---

# 9. Anatomy of a skill

Skills hold standards; personas hold workflow. Never edit a persona to teach it a stack; add a skill and name it in `.agents/profile.md`.

## Three tiers

| Tier | Scope | Examples | Lives |
|---|---|---|---|
| **Universal** | Every codebase | `ticket-writing`, `spec-driven-development`, `mermaid-diagrams`, `clean-code`, `security-expert`, `commit-conventions` | Ships with roster |
| **Stack** | One stack | `effective-go`, `effective-typescript`, `react-native-expo` | Repo or shared library |
| **Repo** | One codebase | `check-helm-config`, `audit-the-deploy-manifests` | Target repo only |

## Structure and modes

```
skills/<name>/
├── SKILL.md            rubric the agent loads on every run
└── references/         files the agent loads on demand
    ├── canon.md        version-pinned primary docs (with URLs)
    └── <catalog>.md    lookup tables, playbooks, worked pairs
```

Keep `SKILL.md` lean and push heavy catalogues into `references/`. Declare both modes up top: **Adhere** (authoring checklist) and **Validate** (ranked review procedure).

## Canon and guardrails

Pin primary doc URLs in `references/canon.md` so personas check versioned docs instead of recalling fast-moving APIs. Close every skill with explicit limits: when not to apply it, what overrides it, and what it must not justify.

## Authoring a skill

Start from [`templates/skill/`](templates/skill/) alongside [`examples/skills/effective-go/`](examples/skills/effective-go/). Name it for the standard (`effective-go`, not `golang-helper`), wire it into your profile's lens table, and follow three rules:

- **Build ladders from real incidents**, not style guides. Rank by consequence, cap around seven rungs.
- **Make rungs checkable** (§7): symptom, consequence, location.
- **Test on a real diff** before trusting it.

---

# 10. The profile

`.agents/profile.md` is the single file each repo writes ([`templates/profile.md`](templates/profile.md)):

| Section | Answers |
|---|---|
| Stack and authority | Stack summary and conflict-winning rules file |
| Paths | Spec, review, and generated directories plus ticket prefix (`Specs: none` skips the spec file gate while keeping the *why* check) |
| Reference codebase | Optional external codebase for greenfield ports |
| Gates | Exact commands and triggers |
| Lenses | Skill-to-scope mapping |
| Spec-worthy | What triggers the spec gate here |
| Hazards | Real failure modes in this codebase |
| Handoffs | Custom edge table, if non-default |
| Escalate elsewhere | Issues belonging in another repo |

Without a profile, personas infer gates from manifests/CI, state what they inferred, never invent commands, and offer once at the end to create the profile. Reading a profile at runtime costs a few tokens and prevents local forks from drifting against upstream persona upgrades.

---

# 11. Harness mapping

| Harness | Personas go | Invoked as | Notes |
|---|---|---|---|
| Claude Code | `.claude/agents/` | subagent or `/holt` via `.claude/commands/` | Symlink into `.agents/` |
| Claude Code plugin | plugin `agents:` manifest | `/plugin install`, then as above | Plugin system handles upgrades |
| Cursor | `.cursor/rules/` | referenced in chat | Frontmatter differs; body ports as-is |
| Codex / `AGENTS.md` | `AGENTS.md` or linked file | pasted or referenced | Point to `.agents/` from root |
| Copilot | `.github/copilot-instructions.md` | implicit | Suits one always-on persona |
| Aider, Cline, others | conventions file | pasted | Body is the prompt |
| No harness | anywhere | paste in chat or read directly | Self-contained instructions |

Keep canonical files in `.agents/` and commit relative symlinks (`git` mode `120000`) instead of copies:

```bash
ln -s ../../.agents/personas/reviewer.md .claude/agents/reviewer.md
```

Tools without subagents simply paste the persona body as a prompt.

---

# 12. Anti-patterns

- **Persona sprawl.** Extra roles create dispatch ambiguity; add one only for a distinct write scope or failure mode.
- **Personality over substance.** Strip character references: what remains must still be a complete instruction set.
- **Fusing stack into persona.** Hardcoding `npm run typecheck` inside a persona forks shared instructions.
- **A persona that writes and reviews.** Breaks review signal (§5).
- **Unrunnable gates.** Slow or credential-blocked gates get skipped silently.
- **Rubrics without limits.** Rules with no "when not to" create over-abstracted helpers.
- **Reimplementing an orchestrator.** State schemas, run IDs, and retry policies belong in external adapters, never in persona files.
- **Unread artifacts.** Specs and reviews disconnected from slugs become theatre.

---

# 13. Adding a persona

Clear three checks first: a distinct write scope, a distinct failure mode, and a one-sentence answer to "why isn't this a skill on an existing persona?"

1. Add `personas/<role>.md` with the six parts in §3 (filename = role, `name` = character).
2. Add `commands/<name>.md` as a thin dispatch checklist.
3. Update the handoff table (§6) and `templates/profile.md`.
4. Register it in the plugin manifest and `install.sh`.
5. Add it to the roster table in `README.md`.

Run it on real work before committing.

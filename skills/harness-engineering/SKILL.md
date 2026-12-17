---
name: harness-engineering
description: Apply OpenAI Harness Engineering principles (Maps over Manuals, Errors as Coaches, Pyramid Summaries, and mechanical invariant enforcement) when maintaining or reviewing an agentic repository.
---

# Harness Engineering

Turn recurring bugs, layer rules, and prose warnings into fast deterministic checks and compact maps.

## Modes

- **Adhere.** Keep `ARCHITECTURE.md` and `docs/specs/INDEX.md` current. When you fix a subtle bug or enforce a boundary, encode it in `.agents/factory.json` (`hazardRules`, `boundaryRules`) or your project check script.
- **Validate.** Flag new hazards or cross-layer imports, check whether `ARCHITECTURE.md` and `docs/specs/INDEX.md` drifted, and call out recurring review findings that belong in `.agents/factory.json`.

## Ladder

1. **Mechanical hazard and boundary checks.** Encode statically checkable hazards from `.agents/profile.md` in `.agents/factory.json` so `harness-check.mjs` catches them before review.
2. **Pyramid summaries.** Keep `ARCHITECTURE.md` to one page and `docs/specs/INDEX.md` current so agents skip reading dozens of stale specs.
3. **Errors as coaches.** Print the file, line, rule, and fix command on every failed check.
4. **Telemetry.** Write structured check results to `.agents/telemetry/` so agents inspect real errors directly.

## Guardrails

- Pair regex rules with `// factory-allow: <rule-id>` for explicit exceptions.
- Do not duplicate typecheckers or formatters in `harness-check.mjs`. Enforce invariants the compiler cannot see.

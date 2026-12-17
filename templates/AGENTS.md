# AGENTS.md — Agentic Software Factory

This repository runs the **Agentic Software Factory** pattern:

1. **Persona bookend workflow (`.agents/`).** `santiago` scopes work and writes specs in `docs/specs/`, `jake` implements in source and proves gates pass, and `holt` reviews against specs, lenses, and hazards in `docs/reviews/`.
2. **Harness engineering (`.agents/factory.json` and `.agents/factory/`).** `ARCHITECTURE.md` and `docs/specs/INDEX.md` give fresh sessions a compact map, `node .agents/factory/harness-check.mjs` enforces hazard and import-boundary rules mechanically, and `node .agents/factory/scenario-runner.mjs` runs holdout scenarios in `scenarios/` with telemetry in `.agents/telemetry/`.
3. **Issue-driven iteration (`bd` / Beads).** Track shared tasks and blockers with `bd ready`, `bd update <id> --claim`, and `bd close <id>`. Do not run `git commit`, `git push`, or Dolt remote sync unless explicitly instructed.

## Commands

- `node .agents/factory/harness-check.mjs` — Check context maps, spec index, hazard rules, and boundaries
- `node .agents/factory/spec-index.mjs --write` — Rebuild `docs/specs/INDEX.md` pyramid summary
- `node .agents/factory/scenario-runner.mjs` — Run holdout behavioral scenarios and capture telemetry
- `node .agents/factory/loop.mjs --dry-run` — Preview the next `bd ready` factory loop run

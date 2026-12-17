# agentic-software-factory

[wetinkerco/agent-personas](https://github.com/wetinkerco/agent-personas) paired with a zero-dependency Node harness (`factory/`) that turns codebase rules into mechanical gates, pyramid summaries, holdout scenarios, and a bounded `bd` loop.

## Roster + Factory

| Layer | Role | Writes |
|---|---|---|
| **Santiago** | Plans, presses on *why*, scopes | `docs/specs/` |
| **Jake** | Implements and proves gates pass | source |
| **Holt** | Spec gate, multi-lens review, hazards | `docs/reviews/` |
| **`factory/`** | Harness checks, spec index, scenarios, `bd` loop | `.agents/telemetry/`, `docs/specs/INDEX.md` |

The persona files stay separate from `factory/`, so the roster still works in any editor or chat without running the harness.

## Install

From the target repo root:

```bash
curl -fsSL https://raw.githubusercontent.com/wetinkerco/agentic-software-factory/main/install.sh | sh -s -- --with-factory
```

Or from a local checkout:

```bash
sh ../agentic-software-factory/install.sh --with-factory --vendor claude
```

Useful flags:

```bash
install.sh --with-factory --vendor cursor|codex|none  # choose vendor links
install.sh --personas reviewer,planner                # subset of the roster
install.sh --check --with-factory                     # report drift only
install.sh --force                                    # overwrite upstream edits (keeps profile/factory.json/AGENTS/ARCHITECTURE)
```

## Setup

1. Fill in `.agents/profile.md` (gates, lenses, hazards) and `ARCHITECTURE.md` (one-page package map).
2. Encode banned patterns and layer boundaries in `.agents/factory.json`.
3. Run the factory tools:

```bash
node .agents/factory/spec-index.mjs --write     # build docs/specs/INDEX.md
node .agents/factory/harness-check.mjs          # check maps, hazards, boundaries, projectCheckCommand
node .agents/factory/scenario-runner.mjs        # run scenarios/*.scenario.json + capture telemetry
node .agents/factory/loop.mjs --dry-run         # preview next bd ready run
```

## Guides

- [`GUIDE.md`](GUIDE.md) — Personas, bookend pattern, handoffs, ladders, skills, and profile format.
- [`FACTORY.md`](FACTORY.md) — Context maps, `factory.json` checks, holdout scenarios, and the bounded loop.

MIT.

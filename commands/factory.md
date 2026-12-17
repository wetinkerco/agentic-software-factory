---
description: Run or preview the Agentic Software Factory pipeline (harness checks, spec index, scenarios, or bounded bd loop)
argument-hint: "[check | index | smoke | plan [--ticket ID] | run --runner \"<cmd>\"]"
---

Run `.agents/factory/` for: $ARGUMENTS

- **`check` (default):** `node .agents/factory/harness-check.mjs`
- **`index`:** `node .agents/factory/spec-index.mjs --write`
- **`smoke`:** `node .agents/factory/scenario-runner.mjs`
- **`plan`:** `node .agents/factory/loop.mjs --dry-run --worktree` (pass `--ticket <id>` or `--slug <slug>` if needed)
- **`run`:** `node .agents/factory/loop.mjs --worktree --runner "<cmd>"` (supports `{role}`, `{persona_file}`, `{prompt}`)

Report real command output. Never skip failing gates or relax holdout scenarios to force a pass.

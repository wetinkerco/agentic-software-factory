# Architecture Map

Keep this map to one page so fresh sessions orient in one read. Update it whenever module boundaries, data flow, or entrypoints change.

## Top-Level Layout

| Path | Role | Allowed Dependencies |
|---|---|---|
| `packages/shared` | Pure domain rules, schemas, deterministic logic | None (no app or runtime I/O imports) |
| `apps/server` | Authoritative state, persistence, transport | `packages/shared` |
| `apps/client` | UI, rendering, client prediction | `packages/shared` (never `apps/server`) |
| `docs/specs/INDEX.md` | Pyramid summary of all specs | — |
| `scenarios/` | Holdout end-to-end scenarios | Public interfaces only |

## Runtime Invariants

- `<e.g. Deterministic domain core: never call Math.random() or Date.now() in shared rules.>`
- `<e.g. Authoritative server validates all client inputs across the transport boundary.>`

## Verification Entrypoints

- Full verification: `<e.g. pnpm factory:verify>`
- Harness invariants: `node .agents/factory/harness-check.mjs`
- Holdout scenarios: `node .agents/factory/scenario-runner.mjs`

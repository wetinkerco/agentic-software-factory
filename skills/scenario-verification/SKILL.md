---
name: scenario-verification
description: Apply StrongDM Software Factory scenario verification (holdout end-to-end scenarios, Digital Twin simulations, and live runtime telemetry) to prevent test gaming and catch integration bugs.
---

# Scenario Verification

Unit tests check isolated functions. Scenarios check whether the assembled system boots, answers requests, and holds up across real boundaries.

## Modes

- **Adhere.** Define end-to-end journeys for user-facing or multi-system changes, and keep local server/client boot reproducible without manual setup.
- **Validate.** Confirm changes ran against real HTTP/WebSocket/DB/DOM boundaries rather than mocks alone, verify `scenarios/` assertions were not weakened, and inspect `.agents/telemetry/last-scenarios.json`.

## Principles

1. **Holdout scenarios.** Store end-to-end journeys in `scenarios/*.scenario.json` (or `--dir`), separate from unit tests. Fix broken code instead of relaxing scenarios.
2. **Digital Twins.** Simulate concurrent clients, ticks, and disconnects deterministically without wall-clock waits or paid APIs.
3. **Runtime telemetry.** Record console errors, uncaught exceptions, failed requests, and daemon logs into `.agents/telemetry/`.

## Guardrails

- Keep scenarios fast and self-contained so `setup` starts and `finally` tears down background processes cleanly.
- Never weaken or delete a failing scenario assertion without fixing the bug or updating an approved spec first.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateBoundaryRules, evaluateHazardRules, runHarnessCheck } from "./harness-check.mjs";
import { buildLoopPlan, executeFactoryLoop, parseReviewVerdict, slugify } from "./loop.mjs";
import { runScenarios } from "./scenario-runner.mjs";
import { checkSpecIndex, writeSpecIndex } from "./spec-index.mjs";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

function makeTempRepo() {
  return mkdtempSync(join(tmpdir(), "asf-test-"));
}

test("spec-index builds and validates pyramid summary index", () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, "docs/specs"), { recursive: true });
    writeFileSync(
      join(dir, "docs/specs/001-initial-slice.md"),
      "---\nDate: 2026-12-16\nStatus: approved\nArea: core\nEffort: 2\n---\n\n# Initial Slice\n\nDeterministic vertical slice for core loop.\n",
    );
    const { count } = writeSpecIndex(dir, {
      paths: { specsDir: "docs/specs", specIndex: "docs/specs/INDEX.md" },
    });
    assert.equal(count, 1);
    const idx = readFileSync(join(dir, "docs/specs/INDEX.md"), "utf8");
    assert.ok(idx.includes("001-initial-slice.md"));
    assert.ok(idx.includes("Deterministic vertical slice"));

    const checked = checkSpecIndex(dir, {
      paths: { specsDir: "docs/specs", specIndex: "docs/specs/INDEX.md" },
      checks: { specFrontmatter: { enabled: true, requiredFields: ["Date", "Status"], legacyAllowList: [] } },
    });
    assert.deepEqual(checked.errors, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("harness-check catches hazard patterns, respects factory-allow, and catches boundary violations", () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, "packages/shared/src"), { recursive: true });
    mkdirSync(join(dir, "apps/client/src"), { recursive: true });

    writeFileSync(
      join(dir, "packages/shared/src/rng.ts"),
      [
        "export const bad = () => Math.random();",
        "export const ok = () => Math.random(); // factory-allow: no-random",
        'import { foo } from "../../../apps/server/src/index";',
      ].join("\n"),
    );

    const hazardFindings = evaluateHazardRules(dir, [
      {
        id: "no-random",
        paths: ["packages/shared/src"],
        forbidRegex: [{ pattern: "\\bMath\\.random\\s*\\(", message: "No Math.random" }],
      },
    ]);
    assert.equal(hazardFindings.length, 1);
    assert.ok(hazardFindings[0].includes("rng.ts:1"));

    const boundaryFindings = evaluateBoundaryRules(dir, [
      {
        id: "shared-pure",
        from: ["packages/shared/src"],
        forbidImports: ["**/apps/**"],
      },
    ]);
    assert.equal(boundaryFindings.length, 1);
    assert.ok(boundaryFindings[0].includes("apps/server/src/index"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runHarnessCheck passes when required maps, index, and rules are satisfied", () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, ".agents"), { recursive: true });
    mkdirSync(join(dir, "docs/specs"), { recursive: true });
    mkdirSync(join(dir, "docs/reviews"), { recursive: true });
    writeFileSync(join(dir, "AGENTS.md"), "# AGENTS\n");
    writeFileSync(join(dir, "ARCHITECTURE.md"), "# ARCHITECTURE\n");
    writeFileSync(join(dir, ".agents/profile.md"), "# Profile\n");
    writeFileSync(join(dir, "docs/reviews/2026-12-16-init.md"), "Verdict: ship\n");
    writeFileSync(
      join(dir, ".agents/factory.json"),
      JSON.stringify({ checks: { reviewsMode: "enforce" } }),
    );
    const report = runHarnessCheck(dir);
    assert.equal(report.ok, true);
    assert.ok(existsSync(join(dir, ".agents/telemetry/last-harness-check.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("scenario-runner executes command scenario and captures telemetry", async () => {
  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, "scenarios"), { recursive: true });
    writeFileSync(
      join(dir, "scenarios/echo.scenario.json"),
      JSON.stringify({
        id: "echo-check",
        steps: [
          {
            type: "command",
            command: "node -e \"console.log(JSON.stringify({ ok: true, status: 'ready' }))\"",
            expectExit: 0,
            stdoutIncludes: ["ready"],
            expectJsonOk: true,
          },
        ],
      }),
    );
    const report = await runScenarios(dir, { requireScenarios: true });
    assert.equal(report.ok, true);
    assert.equal(report.results.length, 1);
    assert.ok(existsSync(join(dir, ".agents/telemetry/last-scenarios.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("loop helpers parse verdicts, slugify, and produce dry-run plans", () => {
  assert.equal(slugify("Add Oakhaven Shrine Portal!"), "add-oakhaven-shrine-portal");
  assert.equal(parseReviewVerdict("## Verdict\nneeds-work — fix bounds"), "needs-work");
  assert.equal(parseReviewVerdict("## Verdict\nship-with-fixes"), "ship-with-fixes");
  assert.equal(parseReviewVerdict("## Verdict\nship"), "ship");

  const dir = makeTempRepo();
  try {
    mkdirSync(join(dir, ".agents"), { recursive: true });
    writeFileSync(join(dir, ".agents/factory.json"), JSON.stringify({ tickets: { provider: "none" } }));
    const plan = buildLoopPlan(dir, { slug: "demo-feature", ticket: "mmo-42" });
    assert.equal(plan.branch, "feat/mmo-42-demo-feature");
    const trace = executeFactoryLoop(plan, { dryRun: true });
    assert.equal(trace.outcome, "dry-run");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("install.sh installs --with-factory cleanly and passes --check", () => {
  const dir = makeTempRepo();
  try {
    const installRes = spawnSync(
      "sh",
      [join(REPO_ROOT, "install.sh"), "--with-factory", "--vendor", "claude"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(installRes.status, 0, installRes.stderr || installRes.stdout);
    assert.ok(existsSync(join(dir, ".agents/factory/harness-check.mjs")));
    assert.ok(existsSync(join(dir, ".agents/skills/harness-engineering/SKILL.md")));
    assert.ok(existsSync(join(dir, ".claude/commands/factory.md")));
    assert.ok(existsSync(join(dir, "ARCHITECTURE.md")));
    assert.ok(existsSync(join(dir, "scenarios/smoke.scenario.json")));

    const checkRes = spawnSync(
      "sh",
      [join(REPO_ROOT, "install.sh"), "--with-factory", "--check"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(checkRes.status, 0, checkRes.stderr || checkRes.stdout);
    assert.ok(checkRes.stdout.includes("in sync with"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

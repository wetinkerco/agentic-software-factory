#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadFactoryConfig, writeTelemetryJson } from "./lib/fs-utils.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Wait until an HTTP endpoint returns an expected status, or reject on timeout.
 * @param {string} url
 * @param {number} timeoutMs
 */
async function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = "not ready";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url} (${lastErr})`);
}

/**
 * Start a background daemon step (e.g., dev/prod server) and wait for readiness.
 * @param {string} repoRoot
 * @param {{ command: string, readyUrl?: string, waitMs?: number, env?: Record<string, string> }} setupItem
 */
async function startBackgroundProcess(repoRoot, setupItem) {
  const child = spawn(setupItem.command, {
    cwd: repoRoot,
    shell: true,
    env: { ...process.env, ...(setupItem.env ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout?.on("data", (chunk) => {
    logs = (logs + chunk.toString()).slice(-8000);
  });
  child.stderr?.on("data", (chunk) => {
    logs = (logs + chunk.toString()).slice(-8000);
  });

  const stop = () => {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  };

  try {
    if (setupItem.readyUrl) {
      await waitForHttp(setupItem.readyUrl, setupItem.waitMs ?? 15000);
    } else if (setupItem.waitMs) {
      await sleep(setupItem.waitMs);
    }
    return { stop, getLogs: () => logs };
  } catch (err) {
    stop();
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`${detail}\n--- process logs ---\n${logs}`);
  }
}

/**
 * Execute a single scenario step.
 * @param {string} repoRoot
 * @param {Record<string, unknown>} step
 * @param {number} defaultTimeoutMs
 */
async function runStep(repoRoot, step, defaultTimeoutMs) {
  const started = Date.now();
  if (step.type === "command" || step.type === "browser_script") {
    const res = spawnSync(step.command, {
      cwd: repoRoot,
      shell: true,
      encoding: "utf8",
      timeout: step.timeoutMs ?? defaultTimeoutMs,
      env: { ...process.env, ...(step.env ?? {}) },
    });
    const stdout = res.stdout ?? "";
    const stderr = res.stderr ?? "";
    const expectedCode = step.expectExit ?? 0;
    assert.equal(
      res.status,
      expectedCode,
      `Command exited with ${res.status} (expected ${expectedCode}): ${step.command}\n${stderr || stdout}`,
    );
    for (const needle of step.stdoutIncludes ?? []) {
      assert.ok(stdout.includes(needle), `Expected stdout to include "${needle}"`);
    }
    for (const needle of step.stdoutExcludes ?? []) {
      assert.equal(stdout.includes(needle), false, `Expected stdout NOT to include "${needle}"`);
    }
    if (step.type === "browser_script" || step.expectJsonOk) {
      const lines = stdout.trim().split("\n").filter(Boolean);
      const parsed = JSON.parse(lines[lines.length - 1]);
      assert.equal(parsed.ok, true, `Browser/JSON telemetry reported failure: ${JSON.stringify(parsed)}`);
      return {
        type: step.type,
        durationMs: Date.now() - started,
        telemetry: parsed,
      };
    }
    return {
      type: step.type,
      durationMs: Date.now() - started,
      stdoutTail: stdout.slice(-1000),
    };
  }

  if (step.type === "http") {
    const res = await fetch(step.url, { method: step.method ?? "GET" });
    const expectedStatus = step.expectStatus ?? 200;
    assert.equal(res.status, expectedStatus, `HTTP ${step.url} returned ${res.status} (expected ${expectedStatus})`);
    const text = await res.text();
    for (const needle of step.bodyIncludes ?? []) {
      assert.ok(text.includes(needle), `HTTP ${step.url} body missing "${needle}"`);
    }
    return {
      type: "http",
      durationMs: Date.now() - started,
      status: res.status,
    };
  }

  throw new Error(`Unknown scenario step type "${step.type}"`);
}

/**
 * Discover and run all `*.scenario.json` files in `scenariosDir`.
 * @param {string} repoRoot
 * @param {{ dir?: string, requireScenarios?: boolean }} [opts]
 */
export async function runScenarios(repoRoot, opts = {}) {
  const { config } = loadFactoryConfig(repoRoot);
  const scenariosDir = resolve(repoRoot, opts.dir ?? config.paths.scenariosDir ?? "scenarios");
  const files = existsSync(scenariosDir)
    ? readdirSync(scenariosDir)
        .filter((f) => f.endsWith(".scenario.json"))
        .sort()
    : [];

  if (files.length === 0) {
    if (opts.requireScenarios) {
      throw new Error(`No *.scenario.json files found in "${scenariosDir}"`);
    }
    return { ok: true, empty: true, scenariosDir, results: [] };
  }

  const results = [];
  for (const file of files) {
    const spec = JSON.parse(readFileSync(join(scenariosDir, file), "utf8"));
    const daemons = [];
    const started = Date.now();
    try {
      for (const setupItem of spec.setup ?? []) {
        if (setupItem.background) {
          daemons.push(await startBackgroundProcess(repoRoot, setupItem));
        } else {
          await runStep(repoRoot, { type: "command", ...setupItem }, spec.timeoutMs ?? 60000);
        }
      }
      const stepResults = [];
      for (const step of spec.steps ?? []) {
        stepResults.push(await runStep(repoRoot, step, spec.timeoutMs ?? 60000));
      }
      results.push({
        id: spec.id ?? file,
        name: spec.name ?? file,
        ok: true,
        durationMs: Date.now() - started,
        steps: stepResults,
      });
    } catch (err) {
      results.push({
        id: spec.id ?? file,
        name: spec.name ?? file,
        ok: false,
        durationMs: Date.now() - started,
        error: err instanceof Error ? err.message : String(err),
        daemonLogs: daemons.map((d) => d.getLogs()),
      });
    } finally {
      for (const d of daemons.reverse()) d.stop();
    }
  }

  const report = {
    finishedAt: new Date().toISOString(),
    scenariosDir,
    ok: results.every((r) => r.ok),
    empty: false,
    results,
  };

  if (config.paths.telemetryDir) {
    writeTelemetryJson(join(repoRoot, config.paths.telemetryDir, "last-scenarios.json"), report);
  }

  return report;
}

async function main() {
  const args = process.argv.slice(2);
  let rootArg = process.cwd();
  let dirArg;
  let requireScenarios = false;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--root" && args[i + 1]) {
      rootArg = args[i + 1];
      i += 1;
    } else if (args[i] === "--dir" && args[i + 1]) {
      dirArg = args[i + 1];
      i += 1;
    } else if (args[i] === "--require-scenarios") {
      requireScenarios = true;
    }
  }

  const report = await runScenarios(resolve(rootArg), { dir: dirArg, requireScenarios });
  if (report.empty) {
    console.log(`[scenario-runner] No *.scenario.json files in ${report.scenariosDir}; skipping.`);
    return;
  }
  for (const r of report.results) {
    if (r.ok) {
      console.log(`[scenario-runner] PASS ${r.id} (${r.durationMs}ms)`);
    } else {
      console.error(`[scenario-runner] FAIL ${r.id}: ${r.error}`);
    }
  }
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`[scenario-runner] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}

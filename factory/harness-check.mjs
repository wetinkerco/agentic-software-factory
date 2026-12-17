#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectTargetFiles, globToRegExp, loadFactoryConfig, writeTelemetryJson } from "./lib/fs-utils.mjs";
import { checkSpecIndex } from "./spec-index.mjs";

const IMPORT_SPECIFIER_REGEX = /(?:import\s+(?:[^"'`]+\s+from\s+)?|export\s+[^"'`]+\s+from\s+|require\s*\(\s*|import\s*\(\s*)["']([^"']+)["']/g;

/**
 * Evaluate declarative hazard regex rules against target source files.
 * Lines containing `factory-allow: <rule-id>` are intentionally exempted.
 * @param {string} repoRoot
 * @param {Array<Record<string, unknown>>} rules
 */
export function evaluateHazardRules(repoRoot, rules) {
  const findings = [];
  for (const rule of rules ?? []) {
    const files = collectTargetFiles(repoRoot, rule.paths ?? [], {
      extensions: rule.extensions ?? [".ts", ".tsx", ".js", ".mjs", ".go", ".py"],
      excludePatterns: rule.exclude ?? [],
    });
    const compiled = (rule.forbidRegex ?? []).map((item) => ({
      rx: new RegExp(item.pattern, item.flags ?? ""),
      message: item.message ?? `Matched forbidden pattern "${item.pattern}"`,
    }));

    for (const file of files) {
      const lines = readFileSync(file.fullPath, "utf8").split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        if (line.includes(`factory-allow: ${rule.id}`)) continue;
        for (const entry of compiled) {
          if (entry.rx.test(line)) {
            findings.push(`[hazard:${rule.id}] ${file.relPath}:${idx + 1} — ${entry.message}`);
          }
        }
      }
    }
  }
  return findings;
}

/**
 * Evaluate import-boundary rules across monorepo layers or packages.
 * @param {string} repoRoot
 * @param {Array<Record<string, unknown>>} rules
 */
export function evaluateBoundaryRules(repoRoot, rules) {
  const findings = [];
  for (const rule of rules ?? []) {
    const files = collectTargetFiles(repoRoot, rule.from ?? [], {
      extensions: rule.extensions ?? [".ts", ".tsx", ".js", ".mjs"],
      excludePatterns: rule.exclude ?? [],
    });
    const forbidMatchers = (rule.forbidImports ?? []).map((p) =>
      p.startsWith("regex:") ? new RegExp(p.slice(6)) : globToRegExp(p),
    );

    for (const file of files) {
      const content = readFileSync(file.fullPath, "utf8");
      const lines = content.split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        if (line.includes(`factory-allow: ${rule.id}`)) continue;
        IMPORT_SPECIFIER_REGEX.lastIndex = 0;
        let match;
        while ((match = IMPORT_SPECIFIER_REGEX.exec(line)) !== null) {
          const specifier = match[1];
          if (forbidMatchers.some((rx) => rx.test(specifier))) {
            findings.push(
              `[boundary:${rule.id}] ${file.relPath}:${idx + 1} imports forbidden target "${specifier}"`,
            );
          }
        }
      }
    }
  }
  return findings;
}

/**
 * Run all generalized Software Factory harness invariants for `repoRoot`.
 * @param {string} repoRoot
 */
export function runHarnessCheck(repoRoot) {
  const { configPath, config } = loadFactoryConfig(repoRoot);
  const errors = [];
  const warnings = [];
  const startedAt = new Date().toISOString();

  // 1. Required context map docs
  for (const [label, relPath, required] of [
    ["house rules", config.paths.houseRules, true],
    ["repo profile", config.paths.profile, true],
    ["architecture map", config.paths.architecture, Boolean(config.checks?.requireArchitectureDoc)],
  ]) {
    if (!relPath || relPath === "none") continue;
    if (required && !existsSync(join(repoRoot, relPath))) {
      errors.push(`Missing ${label} document "${relPath}"`);
    }
  }

  // 2. Specs pyramid index & frontmatter
  if (config.paths.specsDir !== "none" && config.checks?.requireSpecIndex) {
    const specResult = checkSpecIndex(repoRoot, config);
    errors.push(...specResult.errors);
  }

  // 3. Review provenance check
  const reviewsMode = config.checks?.reviewsMode ?? "warn";
  if (reviewsMode !== "off" && config.paths.reviewsDir !== "none") {
    const reviewsDir = join(repoRoot, config.paths.reviewsDir);
    const hasReviews = existsSync(reviewsDir) && readdirSync(reviewsDir).some((f) => f.endsWith(".md"));
    if (!hasReviews) {
      const msg = `No Holt review artifacts found in "${config.paths.reviewsDir}/"`;
      if (reviewsMode === "enforce") errors.push(msg);
      else warnings.push(msg);
    }
  }

  // 4. Hazard & boundary checks
  errors.push(...evaluateHazardRules(repoRoot, config.checks?.hazardRules));
  errors.push(...evaluateBoundaryRules(repoRoot, config.checks?.boundaryRules));

  // 5. Optional repo-specific project check script
  let projectCheckPassed = null;
  if (config.checks?.projectCheckCommand) {
    const res = spawnSync(config.checks.projectCheckCommand, {
      cwd: repoRoot,
      shell: true,
      encoding: "utf8",
    });
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    projectCheckPassed = res.status === 0;
    if (!projectCheckPassed) {
      errors.push(`Project check command failed (${config.checks.projectCheckCommand})`);
    }
  }

  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    repoRoot,
    configPath,
    ok: errors.length === 0,
    errors,
    warnings,
    projectCheckPassed,
  };

  if (config.paths.telemetryDir) {
    writeTelemetryJson(join(repoRoot, config.paths.telemetryDir, "last-harness-check.json"), report);
  }

  return report;
}

function main() {
  const args = process.argv.slice(2);
  let rootArg = process.cwd();
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--root" && args[i + 1]) {
      rootArg = args[i + 1];
      i += 1;
    }
  }

  const report = runHarnessCheck(resolve(rootArg));
  for (const warn of report.warnings) {
    console.warn(`[harness-check] WARN: ${warn}`);
  }
  if (!report.ok) {
    for (const err of report.errors) {
      console.error(`[harness-check] FAIL: ${err}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log("[harness-check] OK — all factory invariants, boundaries, and hazard checks passed.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

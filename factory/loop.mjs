#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadFactoryConfig, writeTelemetryJson } from "./lib/fs-utils.mjs";

const MAX_REVIEW_ROUNDS = 3;

/**
 * Convert arbitrary ticket title text into a clean kebab-case slug.
 * @param {string} text
 */
export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "work-item";
}

/**
 * Query `bd ready --json` for the highest-priority unblocked ticket.
 * @param {string} repoRoot
 */
export function pickNextBeadsTicket(repoRoot) {
  const res = spawnSync("bd", ["ready", "--json"], { cwd: repoRoot, encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`bd ready --json failed: ${res.stderr || res.stdout}`);
  }
  const items = JSON.parse(res.stdout || "[]");
  if (!Array.isArray(items) || items.length === 0) return null;
  return items[0];
}

/**
 * Locate matching spec and latest review file for a slug.
 * @param {string} repoRoot
 * @param {ReturnType<typeof loadFactoryConfig>["config"]} config
 * @param {string} slug
 */
export function findArtifactsForSlug(repoRoot, config, slug) {
  const specsDir = join(repoRoot, config.paths.specsDir);
  const reviewsDir = join(repoRoot, config.paths.reviewsDir);
  const specs =
    config.paths.specsDir !== "none" && existsSync(specsDir)
      ? readdirSync(specsDir)
          .filter((f) => f.endsWith(".md") && f.includes(slug))
          .sort()
      : [];
  const reviews = existsSync(reviewsDir)
    ? readdirSync(reviewsDir)
        .filter((f) => f.endsWith(".md") && f.includes(slug))
        .sort()
    : [];
  return {
    specPath: specs.length > 0 ? join(config.paths.specsDir, specs[specs.length - 1]) : null,
    reviewPath: reviews.length > 0 ? join(config.paths.reviewsDir, reviews[reviews.length - 1]) : null,
    reviewCount: reviews.length,
  };
}

/**
 * Parse Holt's verdict keyword from a review markdown file.
 * @param {string} reviewContent
 */
export function parseReviewVerdict(reviewContent) {
  const lower = reviewContent.toLowerCase();
  if (/\bneeds-spec\b/.test(lower)) return "needs-spec";
  if (/\bneeds-work\b/.test(lower)) return "needs-work";
  if (/\bship-with-fixes\b/.test(lower)) return "ship-with-fixes";
  if (/\bship\b/.test(lower)) return "ship";
  return "unknown";
}

/**
 * Create an isolated git worktree for a factory run if requested.
 * @param {string} repoRoot
 * @param {string} branchName
 */
export function ensureWorktree(repoRoot, branchName) {
  const safeDir = branchName.replaceAll("/", "-");
  const worktreeDir = join(repoRoot, ".worktrees", safeDir);
  if (existsSync(worktreeDir)) return worktreeDir;
  mkdirSync(join(repoRoot, ".worktrees"), { recursive: true });
  const branchCheck = spawnSync("git", ["rev-parse", "--verify", branchName], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const args =
    branchCheck.status === 0
      ? ["worktree", "add", worktreeDir, branchName]
      : ["worktree", "add", "-b", branchName, worktreeDir];
  const res = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`git worktree add failed: ${res.stderr || res.stdout}`);
  }
  return worktreeDir;
}

/**
 * Execute a shell command inside `cwd`, returning structured output.
 * @param {string} command
 * @param {string} cwd
 */
function runShell(command, cwd) {
  const res = spawnSync(command, { cwd, shell: true, encoding: "utf8" });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  };
}

/**
 * Invoke an external runner template command for a persona (`santiago`, `jake`, `holt`).
 * @param {string} runnerTemplate
 * @param {{ role: string, personaPath: string, prompt: string, cwd: string }} ctx
 */
function invokePersonaRunner(runnerTemplate, ctx) {
  const cmd = runnerTemplate
    .replaceAll("{role}", ctx.role)
    .replaceAll("{persona_file}", ctx.personaPath)
    .replaceAll("{prompt}", JSON.stringify(ctx.prompt));
  return runShell(cmd, ctx.cwd);
}

/**
 * Build the execution plan for a ticket or slug.
 * @param {string} repoRoot
 * @param {{ ticket?: string, slug?: string, type?: string, worktree?: boolean }} opts
 */
export function buildLoopPlan(repoRoot, opts) {
  const { config } = loadFactoryConfig(repoRoot);
  let ticket = null;
  if (opts.ticket) {
    const res = spawnSync("bd", ["show", opts.ticket, "--json"], { cwd: repoRoot, encoding: "utf8" });
    if (res.status === 0) {
      const parsed = JSON.parse(res.stdout || "null");
      ticket = Array.isArray(parsed) ? parsed[0] : parsed;
    }
  } else if (!opts.slug && config.tickets?.provider === "beads") {
    ticket = pickNextBeadsTicket(repoRoot);
  }

  const ticketId = ticket?.id ?? opts.ticket ?? "local";
  const slug = opts.slug ?? slugify(ticket?.title ?? "feature");
  const type = opts.type ?? (ticket?.issue_type === "bug" ? "fix" : "feat");
  const branch = (config.tickets?.branchTemplate ?? "{type}/{id}-{slug}")
    .replace("{type}", type)
    .replace("{id}", ticketId)
    .replace("{slug}", slug);
  const artifacts = findArtifactsForSlug(repoRoot, config, slug);

  return {
    repoRoot,
    config,
    ticket,
    ticketId,
    slug,
    type,
    branch,
    useWorktree: Boolean(opts.worktree),
    artifacts,
    gates: config.gates?.verify ?? [],
    smoke: config.gates?.smoke ?? null,
    personas: {
      santiago: ".agents/personas/planner.md",
      jake: ".agents/personas/implementer.md",
      holt: ".agents/personas/reviewer.md",
    },
  };
}

/**
 * Execute the bounded Software Factory loop (`santiago` -> `jake` -> gates -> `holt`).
 * @param {ReturnType<typeof buildLoopPlan>} plan
 * @param {{ runner?: string, dryRun?: boolean }} opts
 */
export function executeFactoryLoop(plan, opts = {}) {
  const trace = {
    startedAt: new Date().toISOString(),
    slug: plan.slug,
    ticketId: plan.ticketId,
    branch: plan.branch,
    dryRun: Boolean(opts.dryRun),
    stages: [],
    outcome: "planned",
  };

  if (opts.dryRun || !opts.runner) {
    trace.outcome = opts.dryRun ? "dry-run" : "no-runner";
    return trace;
  }

  const cwd = plan.useWorktree ? ensureWorktree(plan.repoRoot, plan.branch) : plan.repoRoot;
  trace.worktreeCwd = cwd;

  if (plan.ticket && plan.config.tickets?.provider === "beads") {
    runShell(`bd update ${plan.ticketId} --claim`, cwd);
  }

  // Stage 1: Planner (`santiago`) if specs are enabled and none exists for this slug yet
  if (plan.config.paths.specsDir !== "none" && !plan.artifacts.specPath) {
    const planPrompt = `Read .agents/profile.md and AGENTS.md. Plan ticket ${plan.ticketId} (${plan.ticket?.title ?? plan.slug}) with slug "${plan.slug}".`;
    const res = invokePersonaRunner(opts.runner, {
      role: "santiago",
      personaPath: join(cwd, plan.personas.santiago),
      prompt: planPrompt,
      cwd,
    });
    trace.stages.push({ stage: "santiago", ok: res.ok, status: res.status });
    if (!res.ok) {
      trace.outcome = "planner-failed";
      return trace;
    }
  }

  // Stage 2 & 3: Implement (`jake`) -> Gates -> Review (`holt`), bounded to MAX_REVIEW_ROUNDS
  let feedback = "";
  for (let round = 1; round <= MAX_REVIEW_ROUNDS; round += 1) {
    const implPrompt = [
      `Read .agents/profile.md and implement slug "${plan.slug}" (ticket ${plan.ticketId}).`,
      feedback ? `Address prior feedback:\n${feedback}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const implRes = invokePersonaRunner(opts.runner, {
      role: "jake",
      personaPath: join(cwd, plan.personas.jake),
      prompt: implPrompt,
      cwd,
    });
    trace.stages.push({ stage: "jake", round, ok: implRes.ok, status: implRes.status });
    if (!implRes.ok) {
      trace.outcome = "implementer-failed";
      return trace;
    }

    // Run configured verification gates
    let gateFailure = "";
    for (const gateCmd of plan.gates) {
      const g = runShell(gateCmd, cwd);
      trace.stages.push({ stage: "gate", round, command: gateCmd, ok: g.ok, status: g.status });
      if (!g.ok) {
        gateFailure = `Gate "${gateCmd}" failed:\n${g.stderr || g.stdout}`;
        break;
      }
    }
    if (gateFailure) {
      feedback = gateFailure;
      continue;
    }

    // Run Holt review gate
    const holtPrompt = `Read .agents/profile.md. Review branch changes for slug "${plan.slug}" (round ${round}) and write your review to ${plan.config.paths.reviewsDir}/.`;
    const holtRes = invokePersonaRunner(opts.runner, {
      role: "holt",
      personaPath: join(cwd, plan.personas.holt),
      prompt: holtPrompt,
      cwd,
    });
    const latest = findArtifactsForSlug(cwd, plan.config, plan.slug);
    const verdict = latest.reviewPath
      ? parseReviewVerdict(readFileSync(join(cwd, latest.reviewPath), "utf8"))
      : "unknown";
    trace.stages.push({ stage: "holt", round, ok: holtRes.ok, verdict, reviewPath: latest.reviewPath });

    if (verdict === "ship" || verdict === "ship-with-fixes") {
      trace.outcome = verdict;
      break;
    }
    if (verdict === "needs-spec") {
      trace.outcome = "escalated-needs-spec";
      break;
    }
    if (round === MAX_REVIEW_ROUNDS) {
      trace.outcome = "escalated-max-rounds";
      break;
    }
    feedback = latest.reviewPath
      ? `Holt returned needs-work in ${latest.reviewPath}. Read it and fix all blocking findings.`
      : "Holt returned needs-work. Fix blocking findings.";
  }

  trace.finishedAt = new Date().toISOString();
  if (plan.config.paths.telemetryDir) {
    writeTelemetryJson(join(plan.repoRoot, plan.config.paths.telemetryDir, "runs", `${plan.slug}.json`), trace);
  }
  return trace;
}

function main() {
  const args = process.argv.slice(2);
  let rootArg = process.cwd();
  const opts = { dryRun: false, worktree: false };

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === "--root" && args[i + 1]) opts.root = args[++i];
    else if (a === "--ticket" && args[i + 1]) opts.ticket = args[++i];
    else if (a === "--slug" && args[i + 1]) opts.slug = args[++i];
    else if (a === "--type" && args[i + 1]) opts.type = args[++i];
    else if (a === "--runner" && args[i + 1]) opts.runner = args[++i];
    else if (a === "--worktree") opts.worktree = true;
    else if (a === "--dry-run") opts.dryRun = true;
  }

  rootArg = opts.root ?? rootArg;
  const plan = buildLoopPlan(resolve(rootArg), opts);
  const trace = executeFactoryLoop(plan, opts);
  console.log(JSON.stringify({ plan: { ticketId: plan.ticketId, slug: plan.slug, branch: plan.branch, gates: plan.gates, artifacts: plan.artifacts }, trace }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

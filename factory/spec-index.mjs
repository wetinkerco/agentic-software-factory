#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadFactoryConfig, parseFrontmatter } from "./lib/fs-utils.mjs";

/**
 * Extract the H1 title and first plain-language summary line from a spec body.
 * @param {string} body
 * @param {string} fallbackName
 */
function extractSpecMeta(body, fallbackName) {
  const lines = body.split("\n");
  let title = fallbackName.replace(/\.md$/, "");
  for (const line of lines) {
    const match = /^#\s+(.+)$/.exec(line.trim());
    if (match) {
      title = match[1].trim();
      break;
    }
  }

  let summary = "";
  let skippedTitle = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!skippedTitle) {
      if (/^#\s+/.test(line)) skippedTitle = true;
      continue;
    }
    if (
      !line ||
      line.startsWith("#") ||
      line.startsWith(">") ||
      line.startsWith("```") ||
      line.startsWith("|") ||
      line.startsWith("---") ||
      /^\*\*[A-Za-z0-9_-]+:?\*\*:?/.test(line)
    ) {
      continue;
    }
    summary = line.replace(/^[-*]\s+/, "").replace(/\s+/g, " ").trim();
    if (summary.length > 140) summary = `${summary.slice(0, 137)}...`;
    break;
  }

  return { title, summary: summary || "—" };
}

/**
 * Read all spec files in `specsDir` and build structured metadata records.
 * @param {string} repoRoot
 * @param {ReturnType<typeof loadFactoryConfig>["config"]} config
 */
export function scanSpecs(repoRoot, config) {
  const specsDir = join(repoRoot, config.paths.specsDir);
  if (!existsSync(specsDir)) return [];

  const indexName = config.paths.specIndex.split("/").pop();
  const files = readdirSync(specsDir)
    .filter((f) => f.endsWith(".md") && f !== indexName)
    .sort();

  return files.map((file) => {
    const fullPath = join(specsDir, file);
    const raw = readFileSync(fullPath, "utf8");
    const { data, body } = parseFrontmatter(raw);
    const { title, summary } = extractSpecMeta(body, file);
    return {
      file,
      title,
      summary,
      date: data.Date ?? data.date ?? "—",
      status: data.Status ?? data.status ?? "unmarked",
      area: data.Area ?? data.area ?? "—",
      effort: data.Effort ?? data.effort ?? "—",
      frontmatter: data,
    };
  });
}

/**
 * Render the Pyramid Summary `docs/specs/INDEX.md` markdown.
 * @param {ReturnType<typeof scanSpecs>} specs
 */
export function renderSpecIndex(specs) {
  const lines = [
    "# Specs Index (Pyramid Summary)",
    "",
    "> Auto-indexed by `.agents/factory/spec-index.mjs`. Agents should read this index and `ARCHITECTURE.md` before opening individual specs.",
    "",
    "| Spec | Status | Date | Area | Summary |",
    "|---|---|---|---|---|",
  ];
  for (const s of specs) {
    const safeTitle = s.title.replace(/\|/g, "\\|");
    const safeSummary = s.summary.replace(/\|/g, "\\|");
    lines.push(`| [${s.file}](./${s.file}) — ${safeTitle} | ${s.status} | ${s.date} | ${s.area} | ${safeSummary} |`);
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Write `docs/specs/INDEX.md` for `repoRoot`.
 * @param {string} repoRoot
 * @param {ReturnType<typeof loadFactoryConfig>["config"]} config
 */
export function writeSpecIndex(repoRoot, config) {
  const specs = scanSpecs(repoRoot, config);
  const indexPath = join(repoRoot, config.paths.specIndex);
  mkdirSync(dirname(indexPath), { recursive: true });
  writeFileSync(indexPath, renderSpecIndex(specs), "utf8");
  return { indexPath, count: specs.length };
}

/**
 * Verify that `docs/specs/INDEX.md` exists and references every spec file in `docs/specs/`.
 * @param {string} repoRoot
 * @param {ReturnType<typeof loadFactoryConfig>["config"]} config
 */
export function checkSpecIndex(repoRoot, config) {
  const errors = [];
  const specs = scanSpecs(repoRoot, config);
  if (specs.length === 0) return { errors, count: 0 };

  const indexPath = join(repoRoot, config.paths.specIndex);
  if (!existsSync(indexPath)) {
    errors.push(`Missing spec index "${config.paths.specIndex}". Run: node .agents/factory/spec-index.mjs --write`);
    return { errors, count: specs.length };
  }

  const indexContent = readFileSync(indexPath, "utf8");
  for (const s of specs) {
    if (!indexContent.includes(s.file)) {
      errors.push(`Spec "${s.file}" is missing from "${config.paths.specIndex}". Re-run spec-index --write.`);
    }
  }

  const fmCfg = config.checks?.specFrontmatter;
  if (fmCfg?.enabled) {
    const legacySet = new Set(fmCfg.legacyAllowList ?? []);
    const required = fmCfg.requiredFields ?? ["Date", "Status"];
    for (const s of specs) {
      if (legacySet.has(s.file)) continue;
      for (const field of required) {
        if (!s.frontmatter[field] && !s.frontmatter[field.toLowerCase()]) {
          errors.push(`Spec "${config.paths.specsDir}/${s.file}" missing frontmatter field "${field}"`);
        }
      }
    }
  }

  return { errors, count: specs.length };
}

function main() {
  const args = process.argv.slice(2);
  let rootArg = process.cwd();
  let mode = "check";

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--write") mode = "write";
    else if (args[i] === "--check") mode = "check";
    else if (args[i] === "--root" && args[i + 1]) {
      rootArg = args[i + 1];
      i += 1;
    }
  }

  const { repoRoot, config } = loadFactoryConfig(resolve(rootArg));
  if (mode === "write") {
    const { indexPath, count } = writeSpecIndex(repoRoot, config);
    console.log(`[spec-index] Wrote ${count} spec(s) to ${indexPath}`);
    return;
  }

  const { errors, count } = checkSpecIndex(repoRoot, config);
  if (errors.length > 0) {
    for (const err of errors) console.error(`[spec-index] FAIL: ${err}`);
    process.exitCode = 1;
    return;
  }
  console.log(`[spec-index] OK — ${count} spec(s) indexed cleanly.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

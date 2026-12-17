import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/** Default factory configuration merged with `.agents/factory.json`. */
export const DEFAULT_FACTORY_CONFIG = {
  version: 1,
  paths: {
    houseRules: "AGENTS.md",
    profile: ".agents/profile.md",
    architecture: "ARCHITECTURE.md",
    specsDir: "docs/specs",
    specIndex: "docs/specs/INDEX.md",
    reviewsDir: "docs/reviews",
    scenariosDir: "scenarios",
    telemetryDir: ".agents/telemetry",
  },
  gates: {
    verify: [],
    smoke: null,
  },
  checks: {
    requireArchitectureDoc: true,
    requireSpecIndex: true,
    specFrontmatter: {
      enabled: true,
      requiredFields: ["Date", "Status"],
      legacyAllowList: [],
    },
    reviewsMode: "warn",
    hazardRules: [],
    boundaryRules: [],
    projectCheckCommand: null,
  },
  tickets: {
    provider: "beads",
    prefix: "",
    branchTemplate: "{type}/{id}-{slug}",
  },
};

/**
 * Deep-merge plain objects where arrays and primitives in `override` replace `base`.
 * @param {Record<string, unknown>} base
 * @param {Record<string, unknown>} override
 */
export function deepMerge(base, override) {
  const out = { ...base };
  for (const [key, val] of Object.entries(override ?? {})) {
    if (
      val !== null &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      typeof out[key] === "object" &&
      out[key] !== null &&
      !Array.isArray(out[key])
    ) {
      out[key] = deepMerge(out[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Load `.agents/factory.json` from `repoRoot` merged with defaults.
 * @param {string} repoRoot
 */
export function loadFactoryConfig(repoRoot) {
  const absRoot = resolve(repoRoot);
  const configPath = join(absRoot, ".agents", "factory.json");
  if (!existsSync(configPath)) {
    return { repoRoot: absRoot, configPath: null, config: structuredClone(DEFAULT_FACTORY_CONFIG) };
  }
  const raw = JSON.parse(readFileSync(configPath, "utf8"));
  return {
    repoRoot: absRoot,
    configPath,
    config: deepMerge(DEFAULT_FACTORY_CONFIG, raw),
  };
}

/**
 * Parse YAML-like `Key: Value` frontmatter from the top of a Markdown file.
 * @param {string} markdown
 */
export function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    const data = {};
    for (const line of normalized.split("\n").slice(0, 15)) {
      const m = /^\*\*([A-Za-z0-9_-]+)\*\*:\s*(.+)$/.exec(line.trim());
      if (m) data[m[1].trim()] = m[2].trim();
    }
    return { data, body: normalized };
  }
  const endIdx = normalized.indexOf("\n---", 4);
  if (endIdx === -1) {
    return { data: {}, body: normalized };
  }
  const block = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 4).replace(/^\n+/, "");
  const data = {};
  for (const line of block.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colon = trimmed.indexOf(":");
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    const val = trimmed.slice(colon + 1).trim().replace(/^["']|["']$/g, "");
    data[key] = val;
  }
  return { data, body };
}

/**
 * Recursively collect files under `rootDir` matching optional extensions and exclusions.
 * @param {string} rootDir
 * @param {{ extensions?: string[], ignoreDirs?: Set<string>, excludeRegexes?: RegExp[] }} [opts]
 */
export function walkFiles(rootDir, opts = {}) {
  const extensions = opts.extensions ?? null;
  const ignoreDirs = opts.ignoreDirs ?? new Set(["node_modules", ".git", "dist", "build", ".worktrees"]);
  const excludeRegexes = opts.excludeRegexes ?? [];
  const results = [];

  if (!existsSync(rootDir)) return results;

  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!ignoreDirs.has(entry.name)) visit(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      if (extensions && !extensions.some((ext) => entry.name.endsWith(ext))) continue;
      const rel = relative(rootDir, fullPath).replaceAll("\\", "/");
      if (excludeRegexes.some((rx) => rx.test(rel))) continue;
      results.push({ fullPath, relPath: rel });
    }
  };

  visit(rootDir);
  results.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return results;
}

/**
 * Write JSON telemetry to disk, ensuring parent directories exist.
 * @param {string} filePath
 * @param {unknown} payload
 */
export function writeTelemetryJson(filePath, payload) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

/**
 * Resolve path globs/prefixes from config against `repoRoot` and return matching relative paths.
 * @param {string} repoRoot
 * @param {string[]} pathRoots
 * @param {{ extensions?: string[], excludePatterns?: string[] }} [opts]
 */
export function collectTargetFiles(repoRoot, pathRoots, opts = {}) {
  const excludeRegexes = (opts.excludePatterns ?? []).map((p) => globToRegExp(p));
  const seen = new Set();
  const files = [];
  for (const relRoot of pathRoots) {
    const abs = join(repoRoot, relRoot);
    for (const entry of walkFiles(abs, { extensions: opts.extensions })) {
      const repoRel = relative(repoRoot, entry.fullPath).replaceAll("\\", "/");
      if (seen.has(repoRel)) continue;
      if (excludeRegexes.some((rx) => rx.test(repoRel))) continue;
      seen.add(repoRel);
      files.push({ fullPath: entry.fullPath, relPath: repoRel });
    }
  }
  return files;
}

/**
 * Convert a simple glob (`*`, `**`, `?`) into a RegExp.
 * @param {string} glob
 */
export function globToRegExp(glob) {
  let out = "^";
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        out += ".*";
        i += 1;
        if (glob[i + 1] === "/") i += 1;
      } else {
        out += "[^/]*";
      }
    } else if (ch === "?") {
      out += "[^/]";
    } else if (".+^${}()|[]\\".includes(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  out += "$";
  return new RegExp(out);
}

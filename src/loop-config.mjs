import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const CONFIG_FILENAME = '.feature-pipeline.yaml';

/**
 * Built-in Zero-Config Default Profile.
 * Skills work out of the box with these values when `.feature-pipeline.yaml` is absent.
 */
export const DEFAULT_CONFIG = Object.freeze({
  loop: {
    source: 'auto', // auto (chat -> github -> backlog) | chat | github | backlog
    assignee: 'me', // me | any
    max_tickets: 3,
    max_attempts: 8,
    escalate_after: 3,
    isolation: 'auto', // auto (branch for 1, worktree for queue) | branch | worktree
    test_runner: 'auto',
    base_branch: 'auto',
    outward_gate: 'confirm', // always preview before push/PR/write-back
  },
  e2e: {
    runner: 'auto',
    max_cycles: 3,
    freeze_assertions: true,
    full_regression_on_green: true,
  },
  guard: {
    protected_branches: ['main', 'master', 'production', 'prod', 'staging'],
    block_secrets: true,
    require_plan_complete: true,
  },
});

export const STARTER_YAML = `# Optional override for feature-pipeline (delete this file to use built-in Zero-Config defaults).
# Only specify keys you want to override.

loop:
  source: auto          # auto | chat | github | backlog
  assignee: me          # me | any
  max_tickets: 3
  max_attempts: 8
  escalate_after: 3
  isolation: auto       # auto | branch | worktree
  test_runner: auto     # or explicit command, e.g. "pytest -q"
  base_branch: auto     # or e.g. "develop"
  outward_gate: confirm

e2e:
  runner: auto          # or explicit command, e.g. "pnpm exec playwright test"
  max_cycles: 3
  freeze_assertions: true
  full_regression_on_green: true

guard:
  protected_branches: [main, master, production, prod, staging]
  block_secrets: true
  require_plan_complete: true
`;

function parseScalar(raw) {
  const v = raw.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseScalar(item));
  }
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function stripComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) return line.slice(0, i);
  }
  return line;
}

/**
 * Minimal zero-dependency parser for 2-level YAML config (sections + key/value + list items).
 */
export function parseSimpleYaml(text) {
  const result = {};
  let section = null;
  let listKey = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripComment(rawLine).replace(/\s+$/, '');
    if (!line.trim()) continue;

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0 && trimmed.endsWith(':')) {
      section = trimmed.slice(0, -1).trim();
      if (!result[section]) result[section] = {};
      listKey = null;
      continue;
    }

    if (section && trimmed.startsWith('- ') && listKey) {
      if (!Array.isArray(result[section][listKey])) result[section][listKey] = [];
      result[section][listKey].push(parseScalar(trimmed.slice(2)));
      continue;
    }

    const colon = trimmed.indexOf(':');
    if (colon !== -1 && section) {
      const key = trimmed.slice(0, colon).trim();
      const rest = trimmed.slice(colon + 1).trim();
      if (!rest) {
        listKey = key;
        result[section][key] = [];
      } else {
        listKey = null;
        result[section][key] = parseScalar(rest);
      }
    }
  }
  return result;
}

/**
 * Load effective config for `cwd` (Zero-Config defaults merged with optional `.feature-pipeline.yaml`).
 */
export function loadConfig(cwd = process.cwd()) {
  const configPath = join(resolve(cwd), CONFIG_FILENAME);
  const merged = {
    loop: { ...DEFAULT_CONFIG.loop },
    e2e: { ...DEFAULT_CONFIG.e2e },
    guard: {
      ...DEFAULT_CONFIG.guard,
      protected_branches: [...DEFAULT_CONFIG.guard.protected_branches],
    },
  };

  if (!existsSync(configPath)) {
    return { source: 'default', path: null, config: merged };
  }

  const parsed = parseSimpleYaml(readFileSync(configPath, 'utf8'));
  if (parsed.loop) Object.assign(merged.loop, parsed.loop);
  if (parsed.e2e) Object.assign(merged.e2e, parsed.e2e);
  if (parsed.guard) Object.assign(merged.guard, parsed.guard);

  return { source: 'file', path: configPath, config: merged };
}

/**
 * Write starter `.feature-pipeline.yaml` in `cwd`.
 */
export function initConfig(cwd = process.cwd(), options = {}) {
  const { force = false } = options;
  const target = join(resolve(cwd), CONFIG_FILENAME);
  if (existsSync(target) && !force) {
    return { created: false, path: target, reason: 'already_exists' };
  }
  writeFileSync(target, STARTER_YAML, 'utf8');
  return { created: true, path: target };
}

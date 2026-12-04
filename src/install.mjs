import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getProjectTargets, getProviders, hasSymlinkInProjectPath } from './providers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = resolve(__dirname, '..');
export const SKILLS_ROOT = join(PACKAGE_ROOT, 'skills');

export const SKILL_NAMES = [
  'feature-pipeline',
  'co-brainstorm',
  'grilling',
  'plan-and-living-doc',
  'ticket-source-loop',
  'e2e-verify-loop',
  'layered-review',
];

function walkFiles(dir, base = dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, base));
    } else if (entry.isFile()) {
      results.push({ full, rel: relative(base, full) });
    }
  }
  return results;
}

/**
 * Collect all source files for the bundled skills.
 */
export function collectBundledSkillFiles(skillsRoot = SKILLS_ROOT) {
  const files = [];
  for (const name of SKILL_NAMES) {
    const dir = join(skillsRoot, name);
    if (!existsSync(dir)) continue;
    for (const f of walkFiles(dir, skillsRoot)) {
      files.push({
        skill: name,
        rel: f.rel,
        content: readFileSync(f.full),
        mode: statSync(f.full).mode,
      });
    }
  }
  return files;
}

/**
 * Inspect installation state of bundled skills in a target skillsDir.
 */
export function inspectTarget(skillsDir, bundledFiles = collectBundledSkillFiles()) {
  let missing = 0;
  let current = 0;
  let outdated = 0;

  for (const f of bundledFiles) {
    const dest = join(skillsDir, f.rel);
    if (!existsSync(dest)) {
      missing++;
    } else {
      const existing = readFileSync(dest);
      if (existing.equals(f.content)) current++;
      else outdated++;
    }
  }

  const state =
    missing === bundledFiles.length
      ? 'missing'
      : current === bundledFiles.length
        ? 'current'
        : outdated > 0
          ? 'outdated'
          : 'partial';

  return { state, current, outdated, missing, total: bundledFiles.length };
}

/**
 * Safely copy bundled skills into a single target skillsDir.
 * - Identical files are skipped (`unchanged`).
 * - Modified files are refused unless `force: true` (in which case `.bak` is saved once).
 * - In project mode, refuses to write through symlinks.
 */
export function installToTarget(skillsDir, options = {}) {
  const { force = false, inProjectRoot = null, bundledFiles = collectBundledSkillFiles() } = options;
  const result = { written: [], unchanged: [], refused: [], backedUp: [], unsafe: [] };

  for (const f of bundledFiles) {
    const dest = join(skillsDir, f.rel);
    if (inProjectRoot && hasSymlinkInProjectPath(inProjectRoot, dest)) {
      result.unsafe.push(f.rel);
      continue;
    }

    if (existsSync(dest)) {
      const existing = readFileSync(dest);
      if (existing.equals(f.content)) {
        result.unchanged.push(f.rel);
        continue;
      }
      if (!force) {
        result.refused.push(f.rel);
        continue;
      }
      const bak = `${dest}.bak`;
      if (!existsSync(bak)) {
        copyFileSync(dest, bak);
        result.backedUp.push(f.rel);
      }
    }

    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, f.content, { mode: f.mode });
    result.written.push(f.rel);
  }

  return result;
}

/**
 * Remove only the 7 managed skill folders from a target skillsDir.
 */
export function removeFromTarget(skillsDir, options = {}) {
  const { inProjectRoot = null } = options;
  const removed = [];
  const skipped = [];

  for (const name of SKILL_NAMES) {
    const destDir = join(skillsDir, name);
    if (!existsSync(destDir)) continue;
    if (inProjectRoot && hasSymlinkInProjectPath(inProjectRoot, destDir)) {
      skipped.push(name);
      continue;
    }
    rmSync(destDir, { recursive: true, force: true });
    removed.push(name);
  }
  return { removed, skipped };
}

/**
 * Run global multi-provider `setup` (check or apply).
 */
export function runSetup(options = {}) {
  const {
    check = false,
    force = false,
    onlyProviders = null,
    env = process.env,
    home = undefined,
    skillsRoot = SKILLS_ROOT,
  } = options;

  const bundled = collectBundledSkillFiles(skillsRoot);
  const allProviders = getProviders(env, home);
  const filterSet = onlyProviders ? new Set(onlyProviders.map((s) => s.trim().toLowerCase())) : null;

  const reports = [];
  let detectedCount = 0;

  for (const p of allProviders) {
    const detected = p.detect();
    if (detected) detectedCount++;
    const selected = filterSet ? filterSet.has(p.id) : detected;
    const status = inspectTarget(p.skillsDir, bundled);

    if (!selected) {
      reports.push({
        id: p.id,
        name: p.name,
        skillsDir: p.skillsDir,
        detected,
        selected: false,
        status,
        action: 'skipped',
      });
      continue;
    }

    if (check) {
      reports.push({
        id: p.id,
        name: p.name,
        skillsDir: p.skillsDir,
        detected,
        selected: true,
        status,
        action: 'check',
      });
    } else {
      const outcome = installToTarget(p.skillsDir, { force, bundledFiles: bundled });
      reports.push({
        id: p.id,
        name: p.name,
        skillsDir: p.skillsDir,
        detected,
        selected: true,
        status: inspectTarget(p.skillsDir, bundled),
        action: 'installed',
        outcome,
      });
    }
  }

  // Fallback: if no specific provider was detected and no filter given, offer/install to universal ~/.agents/skills
  if (!filterSet && detectedCount === 0) {
    const uni = reports.find((r) => r.id === 'agents');
    if (uni) {
      uni.selected = true;
      if (check) {
        uni.action = 'check';
      } else {
        uni.outcome = installToTarget(uni.skillsDir, { force, bundledFiles: bundled });
        uni.status = inspectTarget(uni.skillsDir, bundled);
        uni.action = 'installed';
      }
    }
  }

  return reports;
}

/**
 * Enable (install) skills inside a project directory (`.agents/skills` and `.cursor/skills`).
 */
export function runEnable(projectDir, options = {}) {
  const { force = false, skillsRoot = SKILLS_ROOT } = options;
  const bundled = collectBundledSkillFiles(skillsRoot);
  const targets = getProjectTargets(projectDir);
  return targets.map((t) => ({
    ...t,
    outcome: installToTarget(t.skillsDir, {
      force,
      inProjectRoot: projectDir,
      bundledFiles: bundled,
    }),
  }));
}

/**
 * Disable (remove) managed skills inside a project directory.
 */
export function runDisable(projectDir) {
  const targets = getProjectTargets(projectDir);
  return targets.map((t) => ({
    ...t,
    outcome: removeFromTarget(t.skillsDir, { inProjectRoot: projectDir }),
  }));
}

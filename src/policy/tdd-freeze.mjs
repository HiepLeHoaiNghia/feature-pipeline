import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

/**
 * Resolve the git metadata directory (`.git` or worktree gitdir) so freeze state never dirties
 * `git status` or leaks into commits. Falls back to `.feature-pipeline/` when outside git.
 */
export function resolveFreezeFile(cwd = process.cwd()) {
  const absCwd = resolve(cwd);
  try {
    const gitDir = execFileSync('git', ['-C', absCwd, 'rev-parse', '--git-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (gitDir) {
      const resolvedGitDir = isAbsolute(gitDir) ? gitDir : resolve(absCwd, gitDir);
      return join(resolvedGitDir, 'feature-pipeline', 'frozen-tests.json');
    }
  } catch {
    // Not a git repo — fall back to project-local dotfile
  }
  return join(absCwd, '.feature-pipeline', 'frozen-tests.json');
}

function canonicalizePath(p) {
  const abs = resolve(p);
  if (existsSync(abs)) {
    try {
      return realpathSync(abs);
    } catch {
      return abs;
    }
  }
  const parent = dirname(abs);
  if (parent !== abs && existsSync(parent)) {
    try {
      return join(realpathSync(parent), relative(parent, abs));
    } catch {
      return abs;
    }
  }
  return abs;
}

export function resolveRepoRoot(cwd = process.cwd()) {
  const absCwd = canonicalizePath(cwd);
  try {
    const root = execFileSync('git', ['-C', absCwd, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (root) return canonicalizePath(root);
  } catch {
    // Fallback to cwd
  }
  return absCwd;
}

function normalizePathForCompare(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function sha256File(absPath) {
  if (!existsSync(absPath)) return null;
  return createHash('sha256').update(readFileSync(absPath)).digest('hex');
}

/**
 * Load currently frozen test entries for `cwd`.
 * @returns {{ freezeFile: string, repoRoot: string, files: { path: string, sha256: string | null, frozenAt: string }[] }}
 */
export function loadFrozenTests(cwd = process.cwd()) {
  const repoRoot = resolveRepoRoot(cwd);
  const freezeFile = resolveFreezeFile(cwd);
  if (!existsSync(freezeFile)) {
    return { freezeFile, repoRoot, files: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(freezeFile, 'utf8'));
    const files = Array.isArray(parsed?.files) ? parsed.files : [];
    return { freezeFile, repoRoot, files };
  } catch {
    return { freezeFile, repoRoot, files: [] };
  }
}

/**
 * Freeze one or more failing test files after proving RED so an AI agent cannot silently weaken
 * or delete assertions to turn tests green.
 */
export function freezeTestFiles(filePaths, options = {}) {
  const cwd = resolve(options.cwd || process.cwd());
  const { freezeFile, repoRoot, files } = loadFrozenTests(cwd);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const added = [];
  const missing = [];
  const now = new Date().toISOString();

  for (const raw of filePaths) {
    const abs = canonicalizePath(isAbsolute(raw) ? raw : resolve(cwd, raw));
    if (!existsSync(abs)) {
      missing.push(raw);
      continue;
    }
    const rel = normalizePathForCompare(relative(repoRoot, abs));
    const entry = { path: rel, sha256: sha256File(abs), frozenAt: now };
    byPath.set(rel, entry);
    added.push(rel);
  }

  const nextFiles = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  mkdirSync(dirname(freezeFile), { recursive: true });
  writeFileSync(freezeFile, JSON.stringify({ version: 1, files: nextFiles }, null, 2) + '\n', 'utf8');

  return { freezeFile, repoRoot, added, missing, total: nextFiles.length };
}

/**
 * Unfreeze specific test files or all frozen tests (`all: true`).
 */
export function unfreezeTestFiles(filePaths = [], options = {}) {
  const cwd = resolve(options.cwd || process.cwd());
  const { all = false } = options;
  const { freezeFile, repoRoot, files } = loadFrozenTests(cwd);

  if (all) {
    const count = files.length;
    if (existsSync(freezeFile)) unlinkSync(freezeFile);
    return { freezeFile, removed: files.map((f) => f.path), remaining: 0, count };
  }

  const targets = new Set(
    filePaths.map((raw) => {
      const abs = canonicalizePath(isAbsolute(raw) ? raw : resolve(cwd, raw));
      return normalizePathForCompare(relative(repoRoot, abs));
    }),
  );

  const removed = [];
  const kept = [];
  for (const entry of files) {
    if (targets.has(entry.path)) removed.push(entry.path);
    else kept.push(entry);
  }

  if (kept.length === 0) {
    if (existsSync(freezeFile)) unlinkSync(freezeFile);
  } else {
    mkdirSync(dirname(freezeFile), { recursive: true });
    writeFileSync(freezeFile, JSON.stringify({ version: 1, files: kept }, null, 2) + '\n', 'utf8');
  }

  return { freezeFile, removed, remaining: kept.length };
}

/**
 * Check whether editing `targetPath` violates an active TDD test freeze.
 * Explicit rework escape: content containing `tdd-red-rework: <reason>` is allowed.
 */
export function checkFrozenTestEdit(targetPath, content, cwd = process.cwd()) {
  if (!targetPath) return { blocked: false };
  if (/tdd-red-rework:\s*\S/.test(String(content || ''))) {
    return { blocked: false, escaped: true };
  }

  const { repoRoot, files } = loadFrozenTests(cwd);
  if (files.length === 0) return { blocked: false };

  const absTarget = canonicalizePath(isAbsolute(targetPath) ? targetPath : resolve(cwd, targetPath));
  const relTarget = normalizePathForCompare(relative(repoRoot, absTarget));
  const normRaw = normalizePathForCompare(String(targetPath));

  const hit = files.find(
    (entry) =>
      relTarget === entry.path ||
      normRaw === entry.path ||
      normRaw.endsWith('/' + entry.path),
  );

  if (!hit) return { blocked: false };

  return {
    blocked: true,
    rule: 'tdd-frozen-test',
    file: hit.path,
    message:
      `Refusing edit to frozen test "${hit.path}". Fix production code to make the test pass without weakening assertions. ` +
      `If the test itself is genuinely wrong, run "feature-pipeline unfreeze ${hit.path}" or declare "tdd-red-rework: <reason>".`,
  };
}

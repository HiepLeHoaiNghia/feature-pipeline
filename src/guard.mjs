import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { loadConfig } from './loop-config.mjs';

const HOOK_MARKER = '# managed-by: feature-pipeline';

const SECRET_PATTERNS = [
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub PAT', regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/ },
  { name: 'Anthropic API Key', regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'OpenAI API Key', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/ },
  { name: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
];

function git(repoRoot, args) {
  try {
    return execFileSync('git', ['-C', repoRoot, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function getGitRoot(cwd = process.cwd()) {
  return git(resolve(cwd), ['rev-parse', '--show-toplevel']);
}

export function getCurrentBranch(repoRoot) {
  const branch = git(repoRoot, ['symbolic-ref', '--short', 'HEAD']);
  if (branch) return branch;
  return git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']);
}

/**
 * Scan added lines in staged git diff for common secret leaks.
 */
export function scanStagedSecrets(repoRoot) {
  const diff = git(repoRoot, ['diff', '--cached', '-U0', '--no-color']);
  if (!diff) return [];

  const findings = [];
  let currentFile = '<unknown>';
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6);
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const added = line.slice(1);
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(added)) {
        findings.push({ file: currentFile, pattern: pat.name });
      }
    }
  }
  return findings;
}

/**
 * Check a plan.md file for unchecked `- [ ]` tasks.
 */
export function checkPlanFile(planPath) {
  const abs = resolve(planPath);
  if (!existsSync(abs)) {
    return { ok: false, path: abs, error: `Plan file not found: ${abs}` };
  }
  const lines = readFileSync(abs, 'utf8').split(/\r?\n/);
  const unchecked = [];
  let checkedCount = 0;

  lines.forEach((line, idx) => {
    if (/^\s*[-*]\s+\[\s\]\s+/.test(line)) {
      unchecked.push({ line: idx + 1, text: line.trim() });
    } else if (/^\s*[-*]\s+\[[xX]\]\s+/.test(line)) {
      checkedCount++;
    }
  });

  return {
    ok: unchecked.length === 0,
    path: abs,
    checkedCount,
    uncheckedCount: unchecked.length,
    unchecked,
  };
}

/**
 * Run all portable mechanical guardrails (branch, staged secrets, optional plan completeness).
 */
export function runGuardCheck(options = {}) {
  const cwd = resolve(options.cwd || process.cwd());
  const repoRoot = getGitRoot(cwd);
  const { config } = loadConfig(repoRoot || cwd);
  const violations = [];
  const checks = {};

  // 1. Protected branch check
  if (repoRoot && !options.skipBranch) {
    const branch = getCurrentBranch(repoRoot);
    const protectedSet = new Set(config.guard.protected_branches || []);
    const isProtected = Boolean(branch && protectedSet.has(branch));
    checks.branch = { name: branch, protected: isProtected };
    if (isProtected) {
      violations.push({
        rule: 'protected-branch',
        message: `Refusing direct work/commit on protected branch "${branch}". Switch to a feature/fix branch first.`,
      });
    }
  }

  // 2. Staged secret leak check
  if (repoRoot && config.guard.block_secrets && !options.skipSecrets) {
    const secretHits = scanStagedSecrets(repoRoot);
    checks.secrets = { hits: secretHits };
    for (const hit of secretHits) {
      violations.push({
        rule: 'secret-leak',
        message: `Potential ${hit.pattern} staged in ${hit.file}. Remove secrets before committing.`,
      });
    }
  }

  // 3. Plan completeness check (when --plan is provided)
  if (options.plan && config.guard.require_plan_complete) {
    const planRes = checkPlanFile(options.plan);
    checks.plan = planRes;
    if (!planRes.ok) {
      violations.push({
        rule: 'plan-incomplete',
        message: planRes.error
          ? planRes.error
          : `Plan ${planRes.path} still has ${planRes.uncheckedCount} unchecked task(s).`,
      });
    }
  }

  return {
    pass: violations.length === 0,
    repoRoot,
    checks,
    violations,
  };
}

/**
 * Install portable git pre-commit hook into `.git/hooks/pre-commit`.
 */
export function installGitHook(cwd = process.cwd(), options = {}) {
  const { force = false, cliPath = 'feature-pipeline' } = options;
  const repoRoot = getGitRoot(cwd);
  if (!repoRoot) {
    return { ok: false, reason: 'not_git_repo', message: 'Current directory is not inside a git repository.' };
  }

  const hooksDir = join(repoRoot, '.git', 'hooks');
  const hookPath = join(hooksDir, 'pre-commit');
  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, 'utf8');
    if (!existing.includes(HOOK_MARKER) && !force) {
      return {
        ok: false,
        reason: 'existing_hook',
        path: hookPath,
        message: `Existing custom pre-commit hook found at ${hookPath}. Re-run with --force or call "${cliPath} guard check" from your hook.`,
      };
    }
  }

  const script = `#!/usr/bin/env sh
${HOOK_MARKER}
set -eu

if command -v feature-pipeline >/dev/null 2>&1; then
  exec feature-pipeline guard check
fi

if [ -f "${cliPath}" ]; then
  exec node "${cliPath}" guard check
fi

echo "[feature-pipeline] CLI not found on PATH; skipping pre-commit guard." >&2
exit 0
`;

  const customHooksPath = git(repoRoot, ['config', '--get', 'core.hooksPath']);
  const warning =
    customHooksPath && customHooksPath !== '.git/hooks'
      ? `Git core.hooksPath is set to "${customHooksPath}". Git will run hooks from that directory instead of ${hookPath} unless you invoke "feature-pipeline guard check" there or run "git config --local core.hooksPath .git/hooks".`
      : null;

  mkdirSync(hooksDir, { recursive: true });
  writeFileSync(hookPath, script, 'utf8');
  chmodSync(hookPath, 0o755);
  return { ok: true, path: hookPath, ...(warning ? { warning } : {}) };
}

/**
 * Remove the managed git pre-commit hook (never removes user custom hooks).
 */
export function uninstallGitHook(cwd = process.cwd()) {
  const repoRoot = getGitRoot(cwd);
  if (!repoRoot) {
    return { ok: false, reason: 'not_git_repo', message: 'Not inside a git repository.' };
  }
  const hookPath = join(repoRoot, '.git', 'hooks', 'pre-commit');
  if (!existsSync(hookPath)) {
    return { ok: true, removed: false, path: hookPath };
  }
  const existing = readFileSync(hookPath, 'utf8');
  if (!existing.includes(HOOK_MARKER)) {
    return {
      ok: false,
      reason: 'not_managed',
      path: hookPath,
      message: `Pre-commit hook at ${hookPath} is not managed by feature-pipeline; left untouched.`,
    };
  }
  unlinkSync(hookPath);
  return { ok: true, removed: true, path: hookPath };
}

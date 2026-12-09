import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

import { loadConfig } from '../loop-config.mjs';
import { scanText } from './secret-scan.mjs';
import { splitExecutableSegments } from './shell-command-boundary.mjs';
import { checkFrozenTestEdit, resolveFreezeFile, resolveRepoRoot } from './tdd-freeze.mjs';

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'write_file', 'edit_file']);
const BASH_TOOLS = new Set(['Bash', 'bash', 'run_command']);
const POLICY_HOOK_MARKER = '--managed-by=feature-pipeline';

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

function normalizeSlash(p) {
  return String(p || '').replace(/\\/g, '/');
}

function extractWriteContent(toolInput) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  if (typeof toolInput.content === 'string') return toolInput.content;
  if (typeof toolInput.new_string === 'string') return toolInput.new_string;
  if (typeof toolInput.replacement === 'string') return toolInput.replacement;
  if (Array.isArray(toolInput.edits)) {
    return toolInput.edits
      .map((e) => String(e?.new_string ?? e?.replacement ?? e?.Replacement ?? ''))
      .join('\n');
  }
  return '';
}

function extractTargetPath(toolInput) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  return String(toolInput.file_path ?? toolInput.path ?? toolInput.Path ?? '');
}

function extractBashCommand(toolInput) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  return String(toolInput.command ?? toolInput.CommandLine ?? '');
}

function isProtectedGovernancePath(targetPath, cwd) {
  if (!targetPath) return null;
  const repoRoot = resolveRepoRoot(cwd);
  const absTarget = canonicalizePath(isAbsolute(targetPath) ? targetPath : resolve(cwd, targetPath));
  const normAbs = normalizeSlash(absTarget);
  const normRel = normalizeSlash(relative(repoRoot, absTarget));
  const freezeFile = normalizeSlash(canonicalizePath(resolveFreezeFile(cwd)));

  if (normAbs === freezeFile) {
    return 'TDD frozen-test manifest';
  }
  if (normRel === '.git/hooks/pre-commit' || normAbs.endsWith('/.git/hooks/pre-commit')) {
    return 'git pre-commit guardrail hook';
  }
  if (normRel === '.claude/settings.local.json' || normRel === '.claude/settings.json') {
    return 'Claude Code hook settings';
  }
  return null;
}

/**
 * Evaluate a single PreToolUse hook payload deterministically.
 *
 * Checks:
 *  1. `write-secret-gate`        — blocks hardcoded secrets before Write/Edit touches disk.
 *  2. `tdd-frozen-test`          — blocks editing frozen test files during bug-fix loops.
 *  3. `hooks-self-tamper-guard`  — blocks agents from mutating guardrail hooks or freeze manifests.
 *  4. `dangerous-git-bypass`     — blocks live `--no-verify` or force-push to protected branches
 *                                  using quote- and heredoc-aware shell boundary analysis.
 *
 * @param {object} payload - Claude Code / agent hook JSON (`{ tool_name, tool_input, cwd }`).
 * @param {object} [options]
 * @returns {{ pass: boolean, violations: { rule: string, message: string }[] }}
 */
export function evaluatePreToolUse(payload, options = {}) {
  if (!payload || typeof payload !== 'object') {
    return { pass: true, violations: [] };
  }

  const toolName = String(payload.tool_name ?? payload.toolName ?? '');
  const toolInput = payload.tool_input ?? payload.toolInput ?? {};
  const cwd = resolve(options.cwd || payload.cwd || process.cwd());
  const env = options.env || process.env;
  const { config } = loadConfig(resolveRepoRoot(cwd));
  const violations = [];

  if (WRITE_TOOLS.has(toolName)) {
    const filePath = extractTargetPath(toolInput);
    const content = extractWriteContent(toolInput);

    // 1. Self-tamper guard (unless explicitly overridden by human env)
    if (env.FP_ALLOW_HOOK_EDIT !== '1') {
      const protectedKind = isProtectedGovernancePath(filePath, cwd);
      if (protectedKind) {
        violations.push({
          rule: 'hooks-self-tamper-guard',
          message:
            `Refusing direct agent edit to ${protectedKind} (${filePath}). ` +
            'Use feature-pipeline CLI commands or set FP_ALLOW_HOOK_EDIT=1 explicitly.',
        });
      }
    }

    // 2. TDD frozen test guard
    const freezeRes = checkFrozenTestEdit(filePath, content, cwd);
    if (freezeRes.blocked) {
      violations.push({ rule: freezeRes.rule, message: freezeRes.message });
    }

    // 3. Pre-write secret scanner (blocks secrets before touching disk)
    if (
      config.guard.block_secrets &&
      env.FP_ALLOW_SECRET_WRITE !== '1' &&
      content.length >= 8 &&
      !/fp-secret-allow\b/.test(content)
    ) {
      const { findings } = scanText(content);
      for (const f of findings) {
        violations.push({
          rule: 'write-secret-gate',
          message:
            `Blocked write to ${filePath || '<file>'}: detected potential ${f.rule} ` +
            `(line ${f.line}, preview "${f.preview}"). Remove hardcoded secrets before writing.`,
        });
      }
    }
  }

  if (BASH_TOOLS.has(toolName)) {
    const cmd = extractBashCommand(toolInput);
    if (cmd) {
      const segments = splitExecutableSegments(cmd);
      const protectedBranches = new Set(config.guard.protected_branches || []);

      for (const seg of segments) {
        const live = seg.live;

        // 4a. Block git commit/push with --no-verify (or -n on commit) in executable shell only
        if (/\bgit\b(?:\s+-C\s+\S+)*\s+commit\b/.test(live)) {
          if (/(?:^|\s)--no-verify(?:\s|$)/.test(live) || /(?:^|\s)-[a-zA-Z]*n[a-zA-Z]*(?:\s|$)/.test(live)) {
            violations.push({
              rule: 'dangerous-git-bypass',
              message:
                'Blocked "git commit --no-verify" / "-n". Fix the failing pre-commit guardrail instead of bypassing hooks.',
            });
          }
        }
        if (/\bgit\b(?:\s+-C\s+\S+)*\s+push\b/.test(live)) {
          if (/(?:^|\s)--no-verify(?:\s|$)/.test(live)) {
            violations.push({
              rule: 'dangerous-git-bypass',
              message:
                'Blocked "git push --no-verify". Let pre-push checks pass or run manually with explicit user approval.',
            });
          }
          const isForce =
            /(?:^|\s)--force(?:-with-lease)?(?:\s|$)/.test(live) ||
            /(?:^|\s)-[a-zA-Z]*f[a-zA-Z]*(?:\s|$)/.test(live);
          if (isForce) {
            const tokens = live.split(/\s+/);
            const hitBranch = tokens.find((t) => {
              const target = t.includes(':') ? t.split(':').pop() : t;
              return protectedBranches.has(target);
            });
            if (hitBranch) {
              violations.push({
                rule: 'dangerous-git-bypass',
                message: `Blocked force-push targeting protected branch "${hitBranch}".`,
              });
            }
          }
        }

        // 4b. Block shell tampering with frozen-tests manifest or managed pre-commit hook
        if (env.FP_ALLOW_HOOK_EDIT !== '1') {
          const mutatesCmd = /(?:^|\s)(?:rm|mv|chmod|truncate|tee)\b|\bsed\s+-i\b|>\s*/.test(live);
          if (mutatesCmd && /\bfrozen-tests\.json\b/.test(live)) {
            violations.push({
              rule: 'hooks-self-tamper-guard',
              message:
                'Blocked shell mutation of frozen-tests.json. Use "feature-pipeline unfreeze" instead.',
            });
          }
          if (mutatesCmd && /\.git\/hooks\/pre-commit\b/.test(live)) {
            violations.push({
              rule: 'hooks-self-tamper-guard',
              message:
                'Blocked shell mutation of .git/hooks/pre-commit. Use "feature-pipeline guard uninstall" or set FP_ALLOW_HOOK_EDIT=1.',
            });
          }
        }
      }
    }
  }

  return {
    pass: violations.length === 0,
    violations,
  };
}

/**
 * Install the portable PreToolUse hook into project-local `.claude/settings.local.json`
 * without touching the user's global `~/.claude/settings.json` or any existing hooks.
 */
export function installPreToolUseHook(projectDir = process.cwd(), options = {}) {
  const { cliPath = null } = options;
  const root = resolve(projectDir);
  const claudeDir = join(root, '.claude');
  const settingsPath = join(claudeDir, 'settings.local.json');

  let settings = {};
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
    } catch {
      return {
        ok: false,
        path: settingsPath,
        message: `Existing ${settingsPath} is not valid JSON; left untouched.`,
      };
    }
  }

  if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {};
  if (!Array.isArray(settings.hooks.PreToolUse)) settings.hooks.PreToolUse = [];

  const command = cliPath
    ? `node "${cliPath}" policy-hook ${POLICY_HOOK_MARKER}`
    : `npx --no-install feature-pipeline policy-hook ${POLICY_HOOK_MARKER}`;

  const isManagedCommand = (cmd) =>
    typeof cmd === 'string' &&
    (cmd.includes(POLICY_HOOK_MARKER) || cmd.includes('feature-pipeline policy-hook'));

  const alreadyInstalled = settings.hooks.PreToolUse.some(
    (entry) =>
      Array.isArray(entry?.hooks) && entry.hooks.some((h) => isManagedCommand(h?.command)),
  );

  if (alreadyInstalled) {
    return { ok: true, changed: false, path: settingsPath };
  }

  settings.hooks.PreToolUse.push({
    matcher: 'Write|Edit|MultiEdit|Bash',
    hooks: [
      {
        type: 'command',
        command,
      },
    ],
  });

  mkdirSync(claudeDir, { recursive: true });
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', 'utf8');
  return { ok: true, changed: true, path: settingsPath, command };
}

/**
 * Remove only the feature-pipeline managed PreToolUse entry from `.claude/settings.local.json`.
 */
export function uninstallPreToolUseHook(projectDir = process.cwd()) {
  const root = resolve(projectDir);
  const settingsPath = join(root, '.claude', 'settings.local.json');
  if (!existsSync(settingsPath)) {
    return { ok: true, removed: false, path: settingsPath };
  }

  let settings;
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
  } catch {
    return { ok: false, path: settingsPath, message: `Could not parse ${settingsPath}; left untouched.` };
  }

  if (!Array.isArray(settings?.hooks?.PreToolUse)) {
    return { ok: true, removed: false, path: settingsPath };
  }

  const isManagedCommand = (cmd) =>
    typeof cmd === 'string' &&
    (cmd.includes(POLICY_HOOK_MARKER) || cmd.includes('feature-pipeline policy-hook'));

  const before = settings.hooks.PreToolUse.length;
  settings.hooks.PreToolUse = settings.hooks.PreToolUse.filter(
    (entry) =>
      !(Array.isArray(entry?.hooks) && entry.hooks.some((h) => isManagedCommand(h?.command))),
  );

  const removed = settings.hooks.PreToolUse.length < before;
  if (removed) {
    writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', 'utf8');
  }
  return { ok: true, removed, path: settingsPath };
}

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { checkDocFreshness } from '../src/doc-check.mjs';
import { installGitHook, runGuardCheck, uninstallGitHook } from '../src/guard.mjs';
import { PACKAGE_ROOT, runDisable, runEnable, runSetup, SKILL_NAMES } from '../src/install.mjs';
import { initConfig, loadConfig } from '../src/loop-config.mjs';

const CLI = join(PACKAGE_ROOT, 'bin', 'cli.mjs');

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), `fp-test-${prefix}-`));
}

function initGitRepo(dir, branch = 'feature/demo') {
  execFileSync('git', ['init', '-b', branch], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
}

describe('multi-provider setup & project enable/disable', () => {
  it('detects installed providers, installs idempotently, and refuses overwriting modified files unless --force', () => {
    const fakeHome = makeTempDir('home');
    try {
      mkdirSync(join(fakeHome, '.claude'), { recursive: true });
      mkdirSync(join(fakeHome, '.cursor'), { recursive: true });
      mkdirSync(join(fakeHome, '.gemini'), { recursive: true });

      const env = { PATH: '' };
      const preview = runSetup({ check: true, env, home: fakeHome });
      const selected = preview.filter((r) => r.selected).map((r) => r.id).sort();
      assert.deepEqual(selected, ['claude', 'cursor', 'gemini']);

      // First install
      const first = runSetup({ check: false, env, home: fakeHome });
      for (const r of first.filter((x) => x.selected)) {
        assert.ok(r.outcome.written.length > 0);
        assert.equal(r.outcome.refused.length, 0);
        for (const skill of SKILL_NAMES) {
          assert.ok(existsSync(join(r.skillsDir, skill, 'SKILL.md')));
        }
      }

      // Second install is idempotent
      const second = runSetup({ check: false, env, home: fakeHome });
      for (const r of second.filter((x) => x.selected)) {
        assert.equal(r.outcome.written.length, 0);
        assert.ok(r.outcome.unchanged.length > 0);
      }

      // User modifies a skill file -> refused without force, backed up + overwritten with force
      const targetFile = join(fakeHome, '.claude', 'skills', 'grilling', 'SKILL.md');
      writeFileSync(targetFile, '# custom edit\n', 'utf8');

      const refusedRun = runSetup({ check: false, force: false, env, home: fakeHome });
      const claudeRefused = refusedRun.find((r) => r.id === 'claude');
      assert.ok(claudeRefused.outcome.refused.includes(join('grilling', 'SKILL.md')));

      const forcedRun = runSetup({ check: false, force: true, env, home: fakeHome });
      const claudeForced = forcedRun.find((r) => r.id === 'claude');
      assert.ok(claudeForced.outcome.backedUp.includes(join('grilling', 'SKILL.md')));
      assert.ok(existsSync(`${targetFile}.bak`));
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it('falls back to universal .agents/skills when no provider is detected', () => {
    const fakeHome = makeTempDir('empty-home');
    try {
      const res = runSetup({ check: false, env: { PATH: '' }, home: fakeHome });
      const agents = res.find((r) => r.id === 'agents');
      assert.equal(agents.selected, true);
      assert.ok(existsSync(join(fakeHome, '.agents', 'skills', 'feature-pipeline', 'SKILL.md')));
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it('enables and disables managed skills in a project without touching custom skills', () => {
    const project = makeTempDir('project');
    try {
      const customSkill = join(project, '.agents', 'skills', 'my-custom-skill', 'SKILL.md');
      mkdirSync(join(project, '.agents', 'skills', 'my-custom-skill'), { recursive: true });
      writeFileSync(customSkill, '# custom\n', 'utf8');

      runEnable(project);
      assert.ok(existsSync(join(project, '.agents', 'skills', 'e2e-verify-loop', 'SKILL.md')));
      assert.ok(existsSync(join(project, '.cursor', 'skills', 'feature-pipeline', 'SKILL.md')));

      runDisable(project);
      assert.equal(existsSync(join(project, '.agents', 'skills', 'e2e-verify-loop')), false);
      assert.ok(existsSync(customSkill), 'custom skill must remain untouched');
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe('loop-config (Zero-Config Default Profile + optional override)', () => {
  it('returns built-in defaults without a config file and merges .feature-pipeline.yaml overrides', () => {
    const dir = makeTempDir('cfg');
    try {
      const def = loadConfig(dir);
      assert.equal(def.source, 'default');
      assert.equal(def.config.loop.assignee, 'me');
      assert.equal(def.config.loop.max_attempts, 8);
      assert.equal(def.config.e2e.max_cycles, 3);

      const created = initConfig(dir);
      assert.equal(created.created, true);

      writeFileSync(
        join(dir, '.feature-pipeline.yaml'),
        'loop:\n  max_attempts: 5\n  base_branch: develop\ne2e:\n  max_cycles: 4\n',
        'utf8',
      );
      const overridden = loadConfig(dir);
      assert.equal(overridden.source, 'file');
      assert.equal(overridden.config.loop.max_attempts, 5);
      assert.equal(overridden.config.loop.base_branch, 'develop');
      assert.equal(overridden.config.loop.assignee, 'me');
      assert.equal(overridden.config.e2e.max_cycles, 4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('doc-check (living-doc freshness verification)', () => {
  it('returns UNSTAMPED, PASS, and STALE accurately against git commits', () => {
    const repo = makeTempDir('doc');
    try {
      initGitRepo(repo);
      mkdirSync(join(repo, 'src'), { recursive: true });
      writeFileSync(join(repo, 'src', 'app.js'), 'export const x = 1;\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: repo });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'ignore' });
      const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: repo,
        encoding: 'utf8',
      }).trim();

      const docPath = join(repo, 'feature.md');
      writeFileSync(docPath, '# Feature\nUses `src/app.js:1`.\n', 'utf8');
      assert.equal(checkDocFreshness(docPath, { repo }).status, 'UNSTAMPED');

      writeFileSync(
        docPath,
        `# Feature\nUses \`src/app.js:1\`.\n\nVerified against code as of: ${sha}@2026-12-04\n`,
        'utf8',
      );
      assert.equal(checkDocFreshness(docPath, { repo }).status, 'PASS');

      writeFileSync(join(repo, 'src', 'app.js'), 'export const x = 2;\n', 'utf8');
      execFileSync('git', ['add', 'src/app.js'], { cwd: repo });
      execFileSync('git', ['commit', '-m', 'update app'], { cwd: repo, stdio: 'ignore' });

      const stale = checkDocFreshness(docPath, { repo });
      assert.equal(stale.status, 'STALE');
      assert.equal(stale.commits.length, 1);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe('guardrails (protected branch, secrets, plan tasks, git hook)', () => {
  it('blocks protected branches, staged secrets, and unchecked plans; passes on clean feature branch', () => {
    const repo = makeTempDir('guard');
    try {
      initGitRepo(repo, 'main');
      const onMain = runGuardCheck({ cwd: repo });
      assert.equal(onMain.pass, false);
      assert.ok(onMain.violations.some((v) => v.rule === 'protected-branch'));

      // Switch to feature branch
      execFileSync('git', ['checkout', '-b', 'feat/checkout'], { cwd: repo, stdio: 'ignore' });
      assert.equal(runGuardCheck({ cwd: repo }).pass, true);

      // Stage a fake AWS key
      writeFileSync(join(repo, 'leak.txt'), 'AWS_KEY=AKIAIOSFODNN7EXAMPLE\n', 'utf8');
      execFileSync('git', ['add', 'leak.txt'], { cwd: repo });
      const withSecret = runGuardCheck({ cwd: repo });
      assert.equal(withSecret.pass, false);
      assert.ok(withSecret.violations.some((v) => v.rule === 'secret-leak'));

      execFileSync('git', ['rm', '--cached', '-f', 'leak.txt'], { cwd: repo, stdio: 'ignore' });

      // Plan check
      const planPath = join(repo, 'plan.md');
      writeFileSync(planPath, '- [x] Done task\n- [ ] Pending task\n', 'utf8');
      const incomplete = runGuardCheck({ cwd: repo, plan: planPath });
      assert.equal(incomplete.pass, false);
      assert.ok(incomplete.violations.some((v) => v.rule === 'plan-incomplete'));

      writeFileSync(planPath, '- [x] Done task\n- [x] Second task\n', 'utf8');
      assert.equal(runGuardCheck({ cwd: repo, plan: planPath }).pass, true);

      // Hook install & uninstall
      execFileSync('git', ['config', '--local', 'core.hooksPath', '.git/hooks'], { cwd: repo, stdio: 'ignore' });
      const installed = installGitHook(repo, { cliPath: CLI });
      assert.equal(installed.ok, true);
      assert.equal(installed.warning, undefined);
      assert.ok(existsSync(installed.path));

      // Warns when custom core.hooksPath overrides .git/hooks
      execFileSync('git', ['config', '--local', 'core.hooksPath', '/tmp/custom-hooks'], { cwd: repo, stdio: 'ignore' });
      const withCustomHooks = installGitHook(repo, { cliPath: CLI });
      assert.equal(withCustomHooks.ok, true);
      assert.match(withCustomHooks.warning, /core\.hooksPath/);

      const uninstalled = uninstallGitHook(repo);
      assert.equal(uninstalled.ok, true);
      assert.equal(uninstalled.removed, true);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});

describe('CLI verify delegation & repository leak hygiene', () => {
  it('verifies valid and drops fabricated review findings via CLI', () => {
    const repo = makeTempDir('verify');
    try {
      initGitRepo(repo);
      writeFileSync(join(repo, 'index.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: repo });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'ignore' });

      const artifactPath = join(repo, 'findings.json');
      const artifact = {
        gate: 'stage1-spec',
        decision: 'WARN',
        criticals: [
          {
            item: 'Hallucinated citation',
            file: 'nonexistent.js',
            line: 99,
            quote: 'fabricated code',
          },
        ],
        warnings: [
          {
            item: 'Valid cited line',
            file: 'index.js',
            line: 2,
            quote: 'return a + b;',
          },
        ],
      };
      writeFileSync(artifactPath, JSON.stringify(artifact, null, 2), 'utf8');

      const run = spawnSync(process.execPath, [CLI, 'verify', '--repo', repo, '--artifact', artifactPath], {
        encoding: 'utf8',
      });
      assert.equal(run.status, 0, run.stderr);
      const out = JSON.parse(run.stdout);
      assert.equal(out.summary.verified, 1);
      assert.equal(out.summary.dropped, 1);
      assert.equal(out.excluded.length, 1);
      assert.equal(out.excluded[0].file, 'nonexistent.js');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('contains zero internal/company/proprietary leaks across all repository files', () => {
    const forbidden = /\b(memorygrid|glasshouse|techpulse|seopul|adpul|snw|pwsp|pvsn|pwad|eldy)\b/i;
    const leaks = [];

    function scan(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests') continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (entry.isFile()) {
          const text = readFileSync(full, 'utf8');
          const m = forbidden.exec(text);
          if (m) leaks.push(`${full}: matched "${m[0]}"`);
        }
      }
    }

    scan(PACKAGE_ROOT);
    assert.deepEqual(leaks, [], `Found forbidden leaks:\n${leaks.join('\n')}`);
  });
});

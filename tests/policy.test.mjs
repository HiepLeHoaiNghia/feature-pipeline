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

import { PACKAGE_ROOT } from '../src/install.mjs';
import {
  evaluatePreToolUse,
  installPreToolUseHook,
  uninstallPreToolUseHook,
} from '../src/policy/pretooluse-hook.mjs';
import { entropy, scanText } from '../src/policy/secret-scan.mjs';
import {
  liveShellText,
  maskHeredocBodies,
  maskQuotedSpans,
  splitExecutableSegments,
} from '../src/policy/shell-command-boundary.mjs';
import {
  freezeTestFiles,
  loadFrozenTests,
  unfreezeTestFiles,
} from '../src/policy/tdd-freeze.mjs';

const CLI = join(PACKAGE_ROOT, 'bin', 'cli.mjs');

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), `fp-policy-${prefix}-`));
}

function initGitRepo(dir, branch = 'feat/demo') {
  execFileSync('git', ['init', '-b', branch], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
}

describe('shell-command-boundary (quote & heredoc aware)', () => {
  it('masks heredoc bodies and preserves total length + newlines', () => {
    const cmd = "cat > note.md <<'EOF'\ngit push --force main\nEOF\necho done";
    const masked = maskHeredocBodies(cmd);
    assert.equal(masked.length, cmd.length);
    assert.equal(masked.includes('git push'), false);
    assert.ok(masked.includes('echo done'));
  });

  it('keeps $(...) substitutions live inside double quotes while masking plain prose', () => {
    const safeCmd = 'git commit -m "explain --no-verify and git push --force main"';
    const liveSafe = liveShellText(safeCmd);
    assert.equal(liveSafe.includes('--no-verify'), false);
    assert.equal(liveSafe.includes('--force'), false);

    const sneakyCmd = 'echo "ok: $(git commit --no-verify -m bypass)"';
    const liveSneaky = liveShellText(sneakyCmd);
    assert.ok(liveSneaky.includes('git commit --no-verify'));
  });

  it('splits executable segments cleanly without splitting inside quotes', () => {
    const cmd = 'echo "a; b | c" && git status';
    const segs = splitExecutableSegments(cmd);
    assert.equal(segs.length, 2);
    assert.equal(maskQuotedSpans(cmd).length, cmd.length);
    assert.ok(segs[1].live.includes('git status'));
  });
});

describe('secret-scan (single scanner with entropy + placeholder filtering)', () => {
  it('detects common provider keys and masks previews to 4 characters', () => {
    const fakeAws = 'AKIA' + 'IOSFODNN7EXAMPLE';
    const fakeGh = 'ghp_' + 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8';
    const fakeAssign = 'api_key = "r8K9mP2xQ7vL4nW6zT1bY3cH8jF5dS"';
    const res = scanText(`${fakeAws}\n${fakeGh}\n${fakeAssign}\n`);
    const rules = res.findings.map((f) => f.rule);
    assert.ok(rules.includes('aws-access-key-id'));
    assert.ok(rules.includes('github-token'));
    assert.ok(rules.includes('credential-assignment'));
    for (const f of res.findings) {
      assert.equal(f.preview.length, 5); // 4 chars + ellipsis
      assert.equal(f.preview.includes(fakeAws), false);
    }
    assert.ok(entropy('r8K9mP2xQ7vL4nW6zT1bY3cH8jF5dS') >= 3.5);
  });

  it('does not false-positive on placeholders or non-credential identifiers', () => {
    const sample = [
      'api_key = "your-api-key-placeholder-here"',
      'auth_token = "changeme-super-long-sample-value"',
      'password = "xxxxxxxxxxxxxxxxxxxxxxxxxxxx"',
      'tokenizer = "gpt-tokenizer/encoding/o200k_base"',
    ].join('\n');
    assert.deepEqual(scanText(sample).findings, []);
  });
});

describe('PreToolUse policy-hook (secrets, frozen tests, self-tamper, git bypass)', () => {
  it('blocks writes containing hardcoded secrets and allows clean code or explicit fixture opt-out', () => {
    const repo = makeTempDir('secret');
    try {
      initGitRepo(repo);
      const fakeKey = 'sk-ant-' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
      const blocked = evaluatePreToolUse(
        {
          tool_name: 'Write',
          tool_input: { file_path: 'src/config.js', content: `export const K = "${fakeKey}";\n` },
          cwd: repo,
        },
      );
      assert.equal(blocked.pass, false);
      assert.ok(blocked.violations.some((v) => v.rule === 'write-secret-gate'));

      const clean = evaluatePreToolUse({
        tool_name: 'Write',
        tool_input: { file_path: 'src/config.js', content: 'export const K = process.env.API_KEY;\n' },
        cwd: repo,
      });
      assert.equal(clean.pass, true);

      const optedOut = evaluatePreToolUse({
        tool_name: 'Write',
        tool_input: {
          file_path: 'tests/fixture.js',
          content: `// fp-secret-allow\nexport const FAKE = "${fakeKey}";\n`,
        },
        cwd: repo,
      });
      assert.equal(optedOut.pass, true);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('freezes failing tests inside .git metadata (clean git status), blocks weakening edits, and supports unfreeze', () => {
    const repo = makeTempDir('freeze');
    try {
      initGitRepo(repo);
      mkdirSync(join(repo, 'tests'), { recursive: true });
      const testFile = join(repo, 'tests', 'wallet.test.mjs');
      writeFileSync(testFile, 'assert.equal(1, 2);\n', 'utf8');
      execFileSync('git', ['add', '.'], { cwd: repo });
      execFileSync('git', ['commit', '-m', 'add failing test'], { cwd: repo, stdio: 'ignore' });

      const frozen = freezeTestFiles(['tests/wallet.test.mjs'], { cwd: repo });
      assert.deepEqual(frozen.added, ['tests/wallet.test.mjs']);
      assert.equal(loadFrozenTests(repo).files.length, 1);

      // git status must stay clean (freeze manifest lives in .git/feature-pipeline/)
      const status = execFileSync('git', ['status', '--short'], { cwd: repo, encoding: 'utf8' }).trim();
      assert.equal(status, '');

      // Editing frozen test -> BLOCKED
      const blocked = evaluatePreToolUse({
        tool_name: 'Edit',
        tool_input: { file_path: testFile, new_string: 'assert.equal(1, 1);' },
        cwd: repo,
      });
      assert.equal(blocked.pass, false);
      assert.ok(blocked.violations.some((v) => v.rule === 'tdd-frozen-test'));

      // Editing production file -> ALLOWED
      const prodEdit = evaluatePreToolUse({
        tool_name: 'Edit',
        tool_input: { file_path: join(repo, 'src', 'wallet.js'), new_string: 'return a + b;' },
        cwd: repo,
      });
      assert.equal(prodEdit.pass, true);

      // Explicit red rework escape -> ALLOWED
      const escaped = evaluatePreToolUse({
        tool_name: 'Edit',
        tool_input: {
          file_path: testFile,
          new_string: '// tdd-red-rework: fix wrong expected status code\nassert.equal(res, 400);',
        },
        cwd: repo,
      });
      assert.equal(escaped.pass, true);

      // Unfreeze -> ALLOWED
      unfreezeTestFiles(['tests/wallet.test.mjs'], { cwd: repo });
      const afterUnfreeze = evaluatePreToolUse({
        tool_name: 'Edit',
        tool_input: { file_path: testFile, new_string: 'assert.equal(1, 1);' },
        cwd: repo,
      });
      assert.equal(afterUnfreeze.pass, true);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('blocks real --no-verify & protected force-push while never false-firing on prose or heredocs', () => {
    const repo = makeTempDir('bash');
    try {
      initGitRepo(repo);

      // Real bypasses -> BLOCKED
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'git commit --no-verify -m "skip hook"' },
          cwd: repo,
        }).pass,
        false,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'git commit -nm "skip hook"' },
          cwd: repo,
        }).pass,
        false,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'git push --force origin main' },
          cwd: repo,
        }).pass,
        false,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'echo "oops $(git commit --no-verify -m hi)"' },
          cwd: repo,
        }).pass,
        false,
      );

      // False-positive regression checks -> ALLOWED
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'git commit -m "docs: explain why --no-verify and git push --force main are blocked"' },
          cwd: repo,
        }).pass,
        true,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: "cat > docs/guide.md <<'EOF'\nNever run git commit --no-verify or rm .git/hooks/pre-commit\nEOF" },
          cwd: repo,
        }).pass,
        true,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'git push --force-with-lease origin feat/my-branch' },
          cwd: repo,
        }).pass,
        true,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'ls .git/feature-pipeline/frozen-tests.json && rm -f tmp.log' },
          cwd: repo,
        }).pass,
        true,
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('blocks agent self-tampering on hooks and supports clean install/uninstall preserving existing hooks', () => {
    const repo = makeTempDir('tamper');
    try {
      initGitRepo(repo);

      // Direct edit to .git/hooks/pre-commit or .claude/settings.local.json -> BLOCKED
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Write',
          tool_input: { file_path: join(repo, '.git', 'hooks', 'pre-commit'), content: '#!/bin/sh\nexit 0\n' },
          cwd: repo,
        }).pass,
        false,
      );
      assert.equal(
        evaluatePreToolUse({
          tool_name: 'Bash',
          tool_input: { command: 'rm -f .git/hooks/pre-commit' },
          cwd: repo,
        }).pass,
        false,
      );
      // Explicit human override env -> ALLOWED
      assert.equal(
        evaluatePreToolUse(
          {
            tool_name: 'Write',
            tool_input: { file_path: join(repo, '.claude', 'settings.local.json'), content: '{}\n' },
            cwd: repo,
          },
          { env: { FP_ALLOW_HOOK_EDIT: '1' } },
        ).pass,
        true,
      );

      // Preserve existing user hook during install & uninstall
      mkdirSync(join(repo, '.claude'), { recursive: true });
      const settingsPath = join(repo, '.claude', 'settings.local.json');
      writeFileSync(
        settingsPath,
        JSON.stringify({
          hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo custom' }] }] },
        }),
        'utf8',
      );

      const first = installPreToolUseHook(repo, { cliPath: CLI });
      assert.equal(first.ok, true);
      assert.equal(first.changed, true);

      const second = installPreToolUseHook(repo, { cliPath: CLI });
      assert.equal(second.ok, true);
      assert.equal(second.changed, false);

      const afterInstall = JSON.parse(readFileSync(settingsPath, 'utf8'));
      assert.equal(afterInstall.hooks.PreToolUse.length, 2);

      const removed = uninstallPreToolUseHook(repo);
      assert.equal(removed.ok, true);
      assert.equal(removed.removed, true);

      const afterUninstall = JSON.parse(readFileSync(settingsPath, 'utf8'));
      assert.equal(afterUninstall.hooks.PreToolUse.length, 1);
      assert.equal(afterUninstall.hooks.PreToolUse[0].hooks[0].command, 'echo custom');
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('CLI policy-hook exits 2 on block, 0 on warn, and 0 cleanly on malformed/empty stdin', () => {
    const bad = spawnSync(process.execPath, [CLI, 'policy-hook'], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit --no-verify -m x' } }),
      encoding: 'utf8',
    });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /dangerous-git-bypass/);

    const warn = spawnSync(process.execPath, [CLI, 'policy-hook', '--mode', 'warn'], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit --no-verify -m x' } }),
      encoding: 'utf8',
    });
    assert.equal(warn.status, 0);
    assert.match(warn.stderr, /dangerous-git-bypass/);

    const malformed = spawnSync(process.execPath, [CLI, 'policy-hook'], {
      input: 'not-json',
      encoding: 'utf8',
    });
    assert.equal(malformed.status, 0);
  });
});

describe('strict privacy & personal path hygiene', () => {
  it('contains zero personal machine paths or real secrets outside tests/', () => {
    const personalPathRe = /\/Users\/[A-Za-z0-9._-]+|C:\\Users\\[A-Za-z0-9._-]+/;
    const issues = [];

    function scan(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === 'tests') continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (entry.isFile()) {
          if (/\.(png|jpg|jpeg|gif|svg|ico|webp)$/i.test(entry.name)) continue;
          const text = readFileSync(full, 'utf8');
          const pm = personalPathRe.exec(text);
          if (pm) issues.push(`${full}: personal path "${pm[0]}"`);
          const { findings } = scanText(text);
          for (const f of findings) {
            issues.push(`${full}:${f.line}: secret finding ${f.rule} (${f.preview})`);
          }
        }
      }
    }

    scan(PACKAGE_ROOT);
    assert.deepEqual(issues, [], `Privacy/secret hygiene violations:\n${issues.join('\n')}`);
  });
});

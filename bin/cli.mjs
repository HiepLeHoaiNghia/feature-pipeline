#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

import { checkDocFreshness } from '../src/doc-check.mjs';
import { installGitHook, runGuardCheck, uninstallGitHook } from '../src/guard.mjs';
import { PACKAGE_ROOT, runDisable, runEnable, runSetup } from '../src/install.mjs';
import { initConfig, loadConfig } from '../src/loop-config.mjs';
import {
  evaluatePreToolUse,
  installPreToolUseHook,
  uninstallPreToolUseHook,
} from '../src/policy/pretooluse-hook.mjs';
import { freezeTestFiles, loadFrozenTests, unfreezeTestFiles } from '../src/policy/tdd-freeze.mjs';
import { runVerify } from '../src/verify.mjs';

const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));

function printHelp() {
  console.log(`feature-pipeline v${pkg.version} — Portable AI Feature Delivery Workflow & Guardrails

Usage:
  feature-pipeline setup [--check] [--yes] [--force] [--providers a,b]
      Detect AI coding agents (Claude Code, Codex, Gemini/Antigravity, Cursor, omp, .agents)
      and install all 7 workflow skills safely without touching existing settings.

  feature-pipeline enable [--force] [--guard]
      Install workflow skills locally into this project (.agents/skills & .cursor/skills).
      Add --guard to also install the portable git pre-commit guardrail hook.

  feature-pipeline disable
      Remove only feature-pipeline managed skills from this project.

  feature-pipeline verify --repo <path> --artifact <file.json> [--base <ref>] [--head <ref>] [--write]
      Run deterministic V1-V9 citation verification on layered-review findings.

  feature-pipeline doc-check <feature.md> [--repo <path>] [--json]
      Check living-doc git freshness stamp (returns PASS, STALE, or UNSTAMPED).

  feature-pipeline loop-config [--init] [--force] [--json]
      Show active Zero-Config Default Profile (merged with .feature-pipeline.yaml if present),
      or create an optional .feature-pipeline.yaml override with --init.

  feature-pipeline guard check [--plan <plan.md>] [--skip-branch] [--skip-secrets] [--json]
  feature-pipeline guard install [--force]
  feature-pipeline guard uninstall
      Run or install portable mechanical guardrails (protected branch, staged secrets, plan tasks).

  feature-pipeline policy-hook [--mode block|warn]
  feature-pipeline policy-hook install
  feature-pipeline policy-hook uninstall
      Run or install deterministic PreToolUse hooks (secret write gate, TDD frozen tests,
      self-tamper guard, and quote/heredoc-aware git --no-verify blocker).

  feature-pipeline freeze <file...> | --list
  feature-pipeline unfreeze <file...> | --all
      Freeze failing test files after proving RED so AI agents cannot weaken assertions.

Options:
  -h, --help      Show help
  -v, --version   Show version`);
}

function getFlagValue(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return null;
  return args[idx + 1];
}

async function confirmPrompt(question) {
  if (!process.stdin.isTTY) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`${question} [Y/n] `)).trim().toLowerCase();
    return answer === '' || answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }
}

async function handleSetup(args) {
  const check = args.includes('--check');
  const yes = args.includes('--yes') || args.includes('-y');
  const force = args.includes('--force');
  const providersArg = getFlagValue(args, '--providers');
  const onlyProviders = providersArg ? providersArg.split(',').filter(Boolean) : null;

  const preview = runSetup({ check: true, force, onlyProviders });
  console.log('\nDetected AI agent providers:');
  for (const r of preview) {
    const mark = r.selected ? '●' : '○';
    const state = r.selected ? r.status.state : 'not detected';
    console.log(`  ${mark} ${r.name.padEnd(28)} [${state.padEnd(12)}] ${r.skillsDir}`);
  }

  if (check) return 0;

  const targets = preview.filter((r) => r.selected);
  if (targets.length === 0) {
    console.log('\nNo target providers selected. Use --providers claude,codex,gemini,cursor,omp,agents');
    return 1;
  }

  if (!yes) {
    const ok = await confirmPrompt(`\nInstall 7 workflow skills to ${targets.length} provider(s)?`);
    if (!ok) {
      console.log('Cancelled.');
      return 0;
    }
  }

  const results = runSetup({ check: false, force, onlyProviders });
  let hadRefused = false;
  console.log('\nSetup results:');
  for (const r of results.filter((x) => x.selected)) {
    const o = r.outcome;
    console.log(
      `  ✓ ${r.name}: ${o.written.length} written, ${o.unchanged.length} unchanged, ${o.refused.length} refused`,
    );
    if (o.refused.length > 0) {
      hadRefused = true;
      console.log(`    ↳ Refused modified files (re-run with --force to backup .bak & overwrite): ${o.refused.join(', ')}`);
    }
  }
  return hadRefused ? 1 : 0;
}

function handleEnable(args) {
  const force = args.includes('--force');
  const withGuard = args.includes('--guard');
  const cwd = process.cwd();
  const res = runEnable(cwd, { force });
  for (const r of res) {
    console.log(
      `✓ ${r.name}: ${r.outcome.written.length} written, ${r.outcome.unchanged.length} unchanged, ${r.outcome.refused.length} refused`,
    );
  }
  if (withGuard) {
    const cliPath = join(PACKAGE_ROOT, 'bin', 'cli.mjs');
    const g = installGitHook(cwd, { force, cliPath });
    if (g.ok) {
      console.log(`✓ Installed pre-commit guard: ${g.path}`);
      if (g.warning) console.log(`⚠ ${g.warning}`);
    } else {
      console.error(`! Guard hook skipped: ${g.message}`);
    }
  }
  return 0;
}

function handleDisable() {
  const res = runDisable(process.cwd());
  for (const r of res) {
    console.log(`✓ ${r.name}: removed ${r.outcome.removed.length} skill(s)`);
  }
  return 0;
}

function handleDocCheck(args) {
  const asJson = args.includes('--json');
  const repo = getFlagValue(args, '--repo');
  const positional = args.filter(
    (a, i) => !a.startsWith('-') && (i === 0 || args[i - 1] !== '--repo'),
  );
  const docPath = positional[0];
  if (!docPath) {
    console.error('Error: missing <feature.md> path. Usage: feature-pipeline doc-check <feature.md>');
    return 2;
  }

  const result = checkDocFreshness(docPath, { repo });
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.status === 'PASS') {
    console.log(`PASS — ${result.doc} is fresh (stamped ${result.stampedSha}@${result.stampedDate}, 0 drift commits).`);
  } else if (result.status === 'STALE') {
    console.log(`STALE — ${result.doc} drifted by ${result.commits.length} commit(s) since ${result.stampedSha}@${result.stampedDate}:`);
    for (const c of result.commits) console.log(`  - ${c}`);
  } else if (result.status === 'UNSTAMPED') {
    console.log(`UNSTAMPED — ${result.message}`);
  } else {
    console.error(`ERROR — ${result.error}`);
  }

  if (result.status === 'PASS') return 0;
  if (result.status === 'STALE') return 1;
  return 2;
}

function handleLoopConfig(args) {
  const asJson = args.includes('--json');
  const doInit = args.includes('--init');
  const force = args.includes('--force');

  if (doInit) {
    const res = initConfig(process.cwd(), { force });
    if (res.created) {
      console.log(`Created optional override file: ${res.path}`);
      return 0;
    }
    console.error(`Config already exists at ${res.path}. Use --force to overwrite.`);
    return 1;
  }

  const loaded = loadConfig(process.cwd());
  if (asJson) {
    console.log(JSON.stringify(loaded, null, 2));
    return 0;
  }

  console.log(`Config source: ${loaded.source === 'default' ? 'built-in Zero-Config Default Profile' : loaded.path}`);
  console.log(JSON.stringify(loaded.config, null, 2));
  return 0;
}

function handleGuard(args) {
  const sub = args[0] || 'check';
  const rest = args.slice(1);

  if (sub === 'install') {
    const force = rest.includes('--force');
    const cliPath = join(PACKAGE_ROOT, 'bin', 'cli.mjs');
    const res = installGitHook(process.cwd(), { force, cliPath });
    if (res.ok) {
      console.log(`✓ Installed portable pre-commit guardrail at ${res.path}`);
      if (res.warning) console.log(`⚠ ${res.warning}`);
      return 0;
    }
    console.error(`✗ ${res.message}`);
    return 1;
  }

  if (sub === 'uninstall') {
    const res = uninstallGitHook(process.cwd());
    if (res.ok) {
      console.log(res.removed ? `✓ Removed pre-commit guardrail at ${res.path}` : 'No managed pre-commit guardrail found.');
      return 0;
    }
    console.error(`✗ ${res.message}`);
    return 1;
  }

  if (sub === 'check') {
    const asJson = rest.includes('--json');
    const plan = getFlagValue(rest, '--plan');
    const skipBranch = rest.includes('--skip-branch');
    const skipSecrets = rest.includes('--skip-secrets');
    const res = runGuardCheck({ plan, skipBranch, skipSecrets });
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
    } else if (res.pass) {
      console.log('PASS — All guardrails passed.');
    } else {
      console.error(`BLOCKED — ${res.violations.length} guardrail violation(s):`);
      for (const v of res.violations) {
        console.error(`  ✗ [${v.rule}] ${v.message}`);
      }
    }
    return res.pass ? 0 : 1;
  }

  console.error(`Unknown guard subcommand: ${sub}. Expected check | install | uninstall.`);
  return 2;
}

function readStdinText() {
  return new Promise((resolvePromise) => {
    if (process.stdin.isTTY) {
      resolvePromise('');
      return;
    }
    const chunks = [];
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolvePromise(''));
  });
}

async function handlePolicyHook(args) {
  const sub = args[0];
  if (sub === 'install') {
    const cliPath = join(PACKAGE_ROOT, 'bin', 'cli.mjs');
    const res = installPreToolUseHook(process.cwd(), { cliPath });
    if (res.ok) {
      console.log(
        res.changed
          ? `✓ Installed PreToolUse policy hook in ${res.path}`
          : `✓ PreToolUse policy hook already configured in ${res.path}`,
      );
      return 0;
    }
    console.error(`✗ ${res.message}`);
    return 1;
  }

  if (sub === 'uninstall') {
    const res = uninstallPreToolUseHook(process.cwd());
    if (res.ok) {
      console.log(
        res.removed
          ? `✓ Removed PreToolUse policy hook from ${res.path}`
          : 'No managed PreToolUse policy hook found.',
      );
      return 0;
    }
    console.error(`✗ ${res.message}`);
    return 1;
  }

  const mode = getFlagValue(args, '--mode') || 'block';
  const raw = (await readStdinText()).trim();
  if (!raw) return 0;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return 0;
  }

  const result = evaluatePreToolUse(payload);
  if (result.pass) return 0;

  for (const v of result.violations) {
    console.error(`[feature-pipeline:${v.rule}] ${v.message}`);
  }
  return mode === 'warn' ? 0 : 2;
}

function handleFreeze(args) {
  if (args.includes('--list') || args.length === 0) {
    const { files } = loadFrozenTests(process.cwd());
    if (files.length === 0) {
      console.log('No frozen test files.');
      return 0;
    }
    console.log(`Frozen test files (${files.length}):`);
    for (const f of files) console.log(`  - ${f.path}`);
    return 0;
  }

  const paths = args.filter((a) => !a.startsWith('-'));
  const res = freezeTestFiles(paths, { cwd: process.cwd() });
  for (const p of res.added) console.log(`✓ Frozen test: ${p}`);
  for (const m of res.missing) console.error(`✗ File not found: ${m}`);
  return res.missing.length > 0 && res.added.length === 0 ? 1 : 0;
}

function handleUnfreeze(args) {
  const all = args.includes('--all');
  const paths = args.filter((a) => !a.startsWith('-'));
  if (!all && paths.length === 0) {
    console.error('Usage: feature-pipeline unfreeze <file...> | --all');
    return 2;
  }
  const res = unfreezeTestFiles(paths, { cwd: process.cwd(), all });
  if (res.removed.length === 0) {
    console.log('No matching frozen test files found.');
  } else {
    for (const p of res.removed) console.log(`✓ Unfrozen test: ${p}`);
  }
  return 0;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '-h' || cmd === '--help') {
    printHelp();
    process.exit(0);
  }
  if (cmd === '-v' || cmd === '--version') {
    console.log(pkg.version);
    process.exit(0);
  }

  let code = 0;
  if (cmd === 'setup') code = await handleSetup(args.slice(1));
  else if (cmd === 'enable') code = handleEnable(args.slice(1));
  else if (cmd === 'disable') code = handleDisable();
  else if (cmd === 'verify') code = runVerify(args.slice(1));
  else if (cmd === 'doc-check') code = handleDocCheck(args.slice(1));
  else if (cmd === 'loop-config') code = handleLoopConfig(args.slice(1));
  else if (cmd === 'guard') code = handleGuard(args.slice(1));
  else if (cmd === 'policy-hook') code = await handlePolicyHook(args.slice(1));
  else if (cmd === 'freeze') code = handleFreeze(args.slice(1));
  else if (cmd === 'unfreeze') code = handleUnfreeze(args.slice(1));
  else {
    console.error(`Unknown command: ${cmd}\n`);
    printHelp();
    code = 2;
  }
  process.exit(code);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

#!/usr/bin/env node
/**
 * verify-findings.mjs — Standalone, zero-dependency machine citation verifier (V1–V9).
 *
 * Usage:
 *   node verify-findings.mjs --repo <repo-path> --artifact <artifact.json> [--base <ref>] [--head <ref>] [--write]
 *
 * Implements rules V1–V9 from references/verify-findings-spec.md:
 * - Reads files from `git show <head>:<path>` (fallback to working tree for untracked/uncommitted files).
 * - Checks file existence, path traversal, line bounds, and verbatim quote matching (line +-2, then 1..4-line window).
 * - Computes `patchAnchored` when `--base` is provided.
 * - Drops fabricated/out-of-range citations into `excluded[]` with reasons.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';

function parseArgs(argv) {
  const args = { repo: process.cwd(), artifact: null, base: null, head: 'HEAD', write: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo') args.repo = argv[++i];
    else if (a === '--artifact') args.artifact = argv[++i];
    else if (a === '--base') args.base = argv[++i];
    else if (a === '--head') args.head = argv[++i];
    else if (a === '--write') args.write = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node verify-findings.mjs --repo <path> --artifact <file.json> [--base <ref>] [--head HEAD] [--write]');
      process.exit(0);
    }
  }
  if (!args.artifact) {
    console.error('Error: --artifact <file.json> is required');
    process.exit(2);
  }
  return args;
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const lineCountOf = (text) => (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n').length;

function isSafeRepoPath(repoRoot, filePath) {
  if (!filePath || isAbsolute(filePath)) return false;
  const full = resolve(repoRoot, filePath);
  const rel = relative(repoRoot, full);
  return !rel.startsWith('..') && !isAbsolute(rel);
}

function readFileAtHead(repoRoot, head, filePath) {
  if (!isSafeRepoPath(repoRoot, filePath)) return null;
  if (head && head !== 'WORKING_TREE') {
    try {
      return execFileSync('git', ['-C', repoRoot, 'show', `${head}:${filePath}`], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // Fallback to working tree (e.g. uncommitted/untracked changes)
    }
  }
  const full = resolve(repoRoot, filePath);
  if (!existsSync(full)) return null;
  try {
    return readFileSync(full, 'utf8');
  } catch {
    return null;
  }
}

function getDiffHunks(repoRoot, base, head) {
  const hunks = {};
  if (!base) return hunks;
  try {
    const diffRange = head && head !== 'WORKING_TREE' ? `${base}...${head}` : base;
    const diff = execFileSync('git', ['-C', repoRoot, 'diff', '-U0', diffRange], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let currentFile = null;
    for (const line of diff.split('\n')) {
      if (line.startsWith('+++ b/')) {
        currentFile = line.slice(6).trim();
        if (!hunks[currentFile]) hunks[currentFile] = [];
      } else if (currentFile && line.startsWith('@@ ')) {
        const m = line.match(/\+(\d+)(?:,(\d+))?/);
        if (m) {
          const start = Number(m[1]);
          const count = m[2] === undefined ? 1 : Number(m[2]);
          if (count > 0) hunks[currentFile].push([start, start + count - 1]);
        }
      }
    }
  } catch {
    // Non-fatal: patchAnchored will remain null/false
  }
  return hunks;
}

function verifyOne(repoRoot, head, hunks, hasBase, finding) {
  const { file, line, quote } = finding;
  if (!file || !line || line <= 0) {
    return { outcome: 'unverifiable', patchAnchored: null, reason: 'no file:line to check' };
  }
  if (!isSafeRepoPath(repoRoot, file)) {
    return { outcome: 'dropped', patchAnchored: false, reason: 'file resolves outside repository root' };
  }
  const text = readFileAtHead(repoRoot, head, file);
  if (text === null) {
    return { outcome: 'dropped', patchAnchored: false, reason: `file not found at ${head}: ${file}` };
  }
  const lines = text.split('\n');
  const total = lineCountOf(text);
  const isAnchored = (ln) => (hasBase ? (hunks[file] || []).some(([s, e]) => ln >= s && ln <= e) : null);

  if (quote) {
    const nq = norm(quote);
    const near =
      line <= total &&
      norm(lines.slice(Math.max(0, line - 3), Math.min(lines.length, line + 2)).join('\n')).includes(nq);
    if (!near) {
      let found = null;
      for (let w = 1; w <= 4 && found === null; w++) {
        for (let i = 0; i < lines.length; i++) {
          if (norm(lines.slice(i, Math.min(lines.length, i + w)).join('\n')).includes(nq)) {
            found = i + 1;
            break;
          }
        }
      }
      if (found === null) {
        return { outcome: 'dropped', patchAnchored: false, reason: 'quoted text not found anywhere in file' };
      }
      return { outcome: 'verified', line: found, reAnchoredFrom: line, patchAnchored: isAnchored(found) };
    }
  }

  if (line > total) {
    return { outcome: 'dropped', patchAnchored: false, reason: `line ${line} exceeds file length (${total})` };
  }
  return { outcome: 'verified', line, patchAnchored: isAnchored(line) };
}

function main() {
  const args = parseArgs(process.argv);
  const repoRoot = resolve(args.repo);
  const artifact = JSON.parse(readFileSync(args.artifact, 'utf8'));
  const hunks = getDiffHunks(repoRoot, args.base, args.head);
  const hasBase = Boolean(args.base);

  if (!Array.isArray(artifact.excluded)) artifact.excluded = [];
  const summary = { verified: 0, reAnchored: 0, dropped: 0, unverifiable: 0 };

  for (const bucket of ['criticals', 'warnings']) {
    const kept = [];
    for (const f of artifact[bucket] || []) {
      const res = verifyOne(repoRoot, args.head, hunks, hasBase, f);
      if (res.outcome === 'verified') {
        summary.verified++;
        if (res.reAnchoredFrom) summary.reAnchored++;
        kept.push({
          ...f,
          line: res.line,
          citationVerified: true,
          ...(res.reAnchoredFrom ? { reAnchoredFrom: res.reAnchoredFrom } : {}),
          ...(res.patchAnchored !== null ? { patchAnchored: res.patchAnchored } : {}),
        });
      } else if (res.outcome === 'unverifiable') {
        summary.unverifiable++;
        kept.push(f);
      } else {
        summary.dropped++;
        artifact.excluded.push({
          item: f.item,
          file: f.file,
          line: f.line,
          bucket,
          reason: `Dropped by verify-findings: ${res.reason}`,
        });
      }
    }
    artifact[bucket] = kept;
  }

  if (args.write) {
    writeFileSync(args.artifact, JSON.stringify(artifact, null, 2) + '\n', 'utf8');
  }
  console.log(JSON.stringify({ gate: artifact.gate, decision: artifact.decision, summary, excluded: artifact.excluded }, null, 2));
}

main();

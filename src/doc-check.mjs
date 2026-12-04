import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

const STAMP_RE = /Verified against code as of:\s*([0-9a-f]{7,40})@(\d{4}-\d{2}-\d{2})/i;
const PATH_TOKEN_RE = /`([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,8})(?::\d+(?:-\d+)?)?`/g;

function findGitRoot(startDir) {
  try {
    return execFileSync('git', ['-C', startDir, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Extract existing repository file paths cited inside a living doc.
 */
export function extractReferencedPaths(markdown, repoRoot) {
  const found = new Set();
  let m;
  while ((m = PATH_TOKEN_RE.exec(markdown)) !== null) {
    const candidate = m[1].replace(/^\.\//, '');
    if (isAbsolute(candidate) || candidate.startsWith('..')) continue;
    const full = resolve(repoRoot, candidate);
    const rel = relative(repoRoot, full);
    if (rel.startsWith('..') || isAbsolute(rel)) continue;
    if (existsSync(full)) found.add(rel);
  }
  return [...found].sort();
}

/**
 * Check living doc freshness against git history.
 * Returns { status: 'PASS' | 'STALE' | 'UNSTAMPED' | 'ERROR', ... }
 */
export function checkDocFreshness(docPath, options = {}) {
  const absDoc = resolve(docPath);
  if (!existsSync(absDoc)) {
    return { status: 'ERROR', doc: absDoc, error: `File not found: ${absDoc}` };
  }

  const content = readFileSync(absDoc, 'utf8');
  const match = STAMP_RE.exec(content);
  if (!match) {
    return {
      status: 'UNSTAMPED',
      doc: absDoc,
      message: 'Missing freshness stamp (`Verified against code as of: <sha>@<YYYY-MM-DD>`).',
    };
  }

  const [, stampedSha, stampedDate] = match;
  const repoRoot = options.repo ? resolve(options.repo) : findGitRoot(dirname(absDoc));
  if (!repoRoot) {
    return {
      status: 'ERROR',
      doc: absDoc,
      stampedSha,
      stampedDate,
      error: 'Not inside a git repository.',
    };
  }

  // Verify the stamped SHA exists in git history
  try {
    execFileSync('git', ['-C', repoRoot, 'cat-file', '-e', `${stampedSha}^{commit}`], {
      stdio: 'ignore',
    });
  } catch {
    return {
      status: 'ERROR',
      doc: absDoc,
      stampedSha,
      stampedDate,
      error: `Stamped commit ${stampedSha} not found in git history.`,
    };
  }

  const referencedPaths = extractReferencedPaths(content, repoRoot);
  const gitArgs = ['-C', repoRoot, 'log', `${stampedSha}..HEAD`, '--oneline'];
  if (referencedPaths.length > 0) {
    gitArgs.push('--', ...referencedPaths);
  }

  const out = execFileSync('git', gitArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

  const commits = out ? out.split('\n').filter(Boolean) : [];
  if (commits.length === 0) {
    return {
      status: 'PASS',
      doc: absDoc,
      repoRoot,
      stampedSha,
      stampedDate,
      referencedPaths,
      commits: [],
    };
  }

  return {
    status: 'STALE',
    doc: absDoc,
    repoRoot,
    stampedSha,
    stampedDate,
    referencedPaths,
    commits,
  };
}

import { existsSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/**
 * Resolve user-level provider directories, respecting CLAUDE_CONFIG_DIR and CODEX_HOME.
 */
export function resolveUserDirs(env = process.env, home = homedir()) {
  return {
    home,
    claudeDir: env.CLAUDE_CONFIG_DIR || join(home, '.claude'),
    codexDir: env.CODEX_HOME || join(home, '.codex'),
    geminiDir: join(home, '.gemini'),
    cursorDir: join(home, '.cursor'),
    ompDir: join(home, '.omp', 'agent'),
    agentsDir: join(home, '.agents'),
  };
}

/**
 * Checks whether a CLI binary exists on PATH (cross-platform without spawning).
 */
export function isOnPath(bin, env = process.env) {
  const pathEnv = env.PATH || '';
  const sep = process.platform === 'win32' ? ';' : ':';
  const exts = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  for (const dir of pathEnv.split(sep)) {
    if (!dir) continue;
    for (const ext of exts) {
      if (existsSync(join(dir, `${bin}${ext}`))) return true;
    }
  }
  return false;
}

/**
 * All supported AI coding agent providers for global user-level `setup`.
 */
export function getProviders(env = process.env, home = homedir()) {
  const dirs = resolveUserDirs(env, home);
  return [
    {
      id: 'claude',
      name: 'Claude Code',
      skillsDir: join(dirs.claudeDir, 'skills'),
      detect: () => existsSync(dirs.claudeDir) || isOnPath('claude', env),
    },
    {
      id: 'codex',
      name: 'Codex',
      skillsDir: join(dirs.codexDir, 'skills'),
      detect: () => existsSync(dirs.codexDir) || isOnPath('codex', env),
    },
    {
      id: 'gemini',
      name: 'Gemini CLI / Antigravity',
      skillsDir: join(dirs.geminiDir, 'skills'),
      detect: () => existsSync(dirs.geminiDir) || isOnPath('gemini', env) || isOnPath('agy', env),
    },
    {
      id: 'cursor',
      name: 'Cursor',
      skillsDir: join(dirs.cursorDir, 'skills'),
      detect: () => existsSync(dirs.cursorDir) || isOnPath('cursor', env),
    },
    {
      id: 'omp',
      name: 'omp',
      skillsDir: join(dirs.ompDir, 'skills'),
      detect: () => existsSync(dirs.ompDir) || isOnPath('omp', env),
    },
    {
      id: 'agents',
      name: 'Universal (.agents/skills)',
      skillsDir: join(dirs.agentsDir, 'skills'),
      // Always treat universal Open Agent Skills folder as available target when detected or requested
      detect: () => existsSync(dirs.agentsDir),
      universal: true,
    },
  ];
}

/**
 * Project-local skill directories used by `enable` / `disable`.
 */
export function getProjectTargets(projectDir) {
  const root = resolve(projectDir);
  return [
    { id: 'agents', name: 'Project (.agents/skills)', skillsDir: join(root, '.agents', 'skills') },
    { id: 'cursor', name: 'Cursor (.cursor/skills)', skillsDir: join(root, '.cursor', 'skills') },
  ];
}

/**
 * Guard against writing through symlinks inside a project directory.
 */
export function hasSymlinkInProjectPath(projectRoot, targetPath) {
  const root = resolve(projectRoot);
  let cur = resolve(targetPath);
  while (cur !== root && cur !== dirname(cur)) {
    if (existsSync(cur)) {
      try {
        if (lstatSync(cur).isSymbolicLink()) return true;
      } catch {
        return true;
      }
    }
    cur = dirname(cur);
  }
  return false;
}

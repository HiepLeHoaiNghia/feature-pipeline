import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { SKILLS_ROOT } from './install.mjs';

export const VERIFY_SCRIPT = join(
  SKILLS_ROOT,
  'layered-review',
  'scripts',
  'verify-findings.mjs',
);

/**
 * Delegate to the standalone V1-V9 mechanical finding verifier.
 */
export function runVerify(args) {
  const res = spawnSync(process.execPath, [VERIFY_SCRIPT, ...args], {
    stdio: 'inherit',
  });
  return res.status ?? 1;
}

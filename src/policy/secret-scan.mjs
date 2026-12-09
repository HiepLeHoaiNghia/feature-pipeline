/**
 * Zero-dependency secret scanner shared across PreToolUse hooks and git pre-commit guardrails.
 *
 * Contract:
 *  - `scanText(text)` returns `{ findings: [{ rule, line, length, preview }] }`.
 *  - `preview` only shows the first 4 characters (`"AKIA…"`) so logs never become a second copy
 *    of the secret.
 *  - Entropy + placeholder filtering prevents false positives on docs and test fixtures.
 */

const PATTERNS = [
  { rule: 'github-token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/g },
  { rule: 'github-fine-grained-token', re: /\bgithub_pat_[A-Za-z0-9_]{40,}/g },
  { rule: 'aws-access-key-id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { rule: 'private-key-block', re: /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/g },
  { rule: 'slack-token', re: /\bxox[abprs]-[0-9A-Za-z-]{10,}/g },
  { rule: 'stripe-live-key', re: /\b[rs]k_live_[0-9A-Za-z]{16,}/g },
  { rule: 'live-key-hyphenated', re: /\b[rs]k-live-[0-9A-Za-z]{16,}/g },
  { rule: 'openai-style-key', re: /\bsk-[A-Za-z0-9]{32,}/g },
  { rule: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{32,}/g },
  { rule: 'openai-project-key', re: /\bsk-proj-[A-Za-z0-9_-]{32,}/g },
  { rule: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
];

const ASSIGNMENT =
  /\b\w*(?:api[_-]?key|secret|token|password|passwd)s?\b\s*[:=]\s*["']([^"'\s]{20,})["']/gi;
const PLACEHOLDER =
  /(?:example|sample|placeholder|changeme|change-me|your[-_]|<[^>]+>|\$\{|\{\{|xxxx|\*\*\*\*|0000|1234)/i;
const MIN_ENTROPY = 3.5;

/**
 * Compute Shannon entropy in bits per character.
 * @param {string} s
 * @returns {number}
 */
export function entropy(s) {
  const chars = [...s];
  if (chars.length === 0) return 0;
  const counts = new Map();
  for (const ch of chars) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / chars.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const maskPreview = (match) => `${match.slice(0, 4)}…`;

/**
 * Scan arbitrary text for hardcoded credentials and secret material.
 * @param {string} text
 * @returns {{ findings: { rule: string, line: number, length: number, preview: string }[] }}
 */
export function scanText(text) {
  if (typeof text !== 'string') {
    throw new TypeError(`scanText needs a string, got ${text === null ? 'null' : typeof text}`);
  }
  const findings = [];
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length < 8) continue;

    for (const { rule, re } of PATTERNS) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) {
        findings.push({
          rule,
          line: i + 1,
          length: m[0].length,
          preview: maskPreview(m[0]),
        });
      }
    }

    ASSIGNMENT.lastIndex = 0;
    for (const m of line.matchAll(ASSIGNMENT)) {
      const value = m[1];
      if (PLACEHOLDER.test(value) || entropy(value) < MIN_ENTROPY) continue;
      findings.push({
        rule: 'credential-assignment',
        line: i + 1,
        length: value.length,
        preview: maskPreview(value),
      });
    }
  }

  return { findings };
}

export const SECRET_RULES = [...PATTERNS.map((p) => p.rule), 'credential-assignment'];

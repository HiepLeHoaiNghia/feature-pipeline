/**
 * Quote- and heredoc-aware shell boundary utilities for deterministic PreToolUse policy hooks.
 *
 * All masking passes are length-preserving (1-for-1 character replacement), so match indices in
 * masked strings map directly back to offsets in the original command string.
 */

/**
 * Replace heredoc bodies (between `<<[-]?DELIM` and its closing line) with `'x'` while preserving
 * newlines and total string length.
 *
 * @param {string} cmd
 * @returns {string}
 */
export function maskHeredocBodies(cmd) {
  if (!cmd) return '';
  const HEREDOC_OPEN_RE = /<<-?\s*(['"]?)([A-Za-z_][\w.-]*)\1/g;
  let out = cmd;
  let searchFrom = 0;
  let opener;

  HEREDOC_OPEN_RE.lastIndex = searchFrom;
  while ((opener = HEREDOC_OPEN_RE.exec(cmd)) !== null) {
    const delim = opener[2];
    const openerEnd = opener.index + opener[0].length;
    const bodyStart = cmd.indexOf('\n', openerEnd);
    if (bodyStart === -1) break;

    const escapedDelim = delim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const closeRe = new RegExp(`^[ \\t]*${escapedDelim}[ \\t]*$`, 'm');
    const afterOpenerLine = cmd.slice(bodyStart + 1);
    const closeMatch = closeRe.exec(afterOpenerLine);
    const bodyEnd = closeMatch ? bodyStart + 1 + closeMatch.index : cmd.length;

    const before = out.slice(0, bodyStart + 1);
    const body = out.slice(bodyStart + 1, bodyEnd);
    const masked = body.replace(/[^\n]/g, 'x');
    const after = out.slice(bodyEnd);
    out = before + masked + after;

    searchFrom = bodyEnd;
    HEREDOC_OPEN_RE.lastIndex = searchFrom;
  }
  return out;
}

/**
 * Replace contents of single-quoted, double-quoted, and backtick spans with `'x'`, preserving
 * delimiters and total length.
 *
 * @param {string} cmd
 * @returns {string}
 */
export function maskQuotedSpans(cmd) {
  if (!cmd) return '';
  let out = '';
  let i = 0;
  const len = cmd.length;

  while (i < len) {
    const ch = cmd[i];
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len && cmd[i] !== "'") {
        out += 'x';
        i++;
      }
      if (i < len) {
        out += cmd[i];
        i++;
      }
    } else if (ch === '"' || ch === '`') {
      const quote = ch;
      out += quote;
      i++;
      while (i < len && cmd[i] !== quote) {
        if (cmd[i] === '\\' && i + 1 < len) {
          out += 'xx';
          i += 2;
        } else {
          out += 'x';
          i++;
        }
      }
      if (i < len) {
        out += cmd[i];
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }

  return out;
}

function closeAt(s, from, ch) {
  for (let j = from; j < s.length; j++) {
    if (s[j] === '\\') {
      j++;
      continue;
    }
    if (s[j] === ch) return j;
  }
  return s.length - 1;
}

function closeParen(s, open) {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === "'") {
      const k = s.indexOf("'", j + 1);
      j = k === -1 ? s.length : k;
      continue;
    }
    if (s[j] === '"') {
      j = closeAt(s, j + 1, '"');
      continue;
    }
    if (s[j] === '(') depth++;
    if (s[j] === ')' && --depth === 0) return j;
  }
  return s.length - 1;
}

function substitutionEnd(s, j) {
  if (s.startsWith('$(', j)) return closeParen(s, j + 1);
  if (s[j] === '`') return closeAt(s, j + 1, '`');
  return -1;
}

function readDoubleQuoted(s, i) {
  let text = '"';
  let j = i + 1;
  while (j < s.length && s[j] !== '"') {
    const subEnd = substitutionEnd(s, j);
    if (subEnd !== -1) {
      text += s.slice(j, subEnd + 1);
      j = subEnd + 1;
      continue;
    }
    const width = s[j] === '\\' && j + 1 < s.length ? 2 : 1;
    text += 'x'.repeat(width);
    j += width;
  }
  return { text: text + s.slice(j, j + 1), next: j + 1 };
}

function readSingleQuoted(s, i) {
  let end = i + 1;
  while (end < s.length && s[end] !== "'") end++;
  return { text: "'" + 'x'.repeat(end - i - 1) + s.slice(end, end + 1), next: end + 1 };
}

/**
 * Return only the portions of a shell command that bash actually executes, replacing heredoc
 * bodies, single-quoted strings, and plain double-quoted text with `'x'` while keeping `$(...)`
 * and backtick command substitutions readable.
 *
 * @param {string} cmd
 * @returns {string}
 */
export function liveShellText(cmd) {
  if (!cmd) return '';
  const src = maskHeredocBodies(cmd);
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'") {
      const res = readSingleQuoted(src, i);
      out += res.text;
      i = res.next;
    } else if (ch === '"') {
      const res = readDoubleQuoted(src, i);
      out += res.text;
      i = res.next;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

const SEGMENT_END_RE = /(?<!\\)[;|\n]|(?<![\\<>])&(?!>)/g;

/**
 * Split a shell command into executable segments at real unquoted boundaries (`;`, `|`, `&&`,
 * `||`, newlines) and return each segment's masked executable text alongside its raw text.
 *
 * @param {string} cmd
 * @returns {{ live: string, raw: string }[]}
 */
export function splitExecutableSegments(cmd) {
  if (!cmd) return [];
  const live = liveShellText(cmd);
  const segments = [];
  let start = 0;

  SEGMENT_END_RE.lastIndex = 0;
  let m;
  while ((m = SEGMENT_END_RE.exec(live)) !== null) {
    const end = m.index;
    const liveSeg = live.slice(start, end).trim();
    const rawSeg = cmd.slice(start, end).trim();
    if (liveSeg) segments.push({ live: liveSeg, raw: rawSeg });
    start = end + m[0].length;
    if (live[start] === '&' || live[start] === '|') start++;
  }

  const tailLive = live.slice(start).trim();
  const tailRaw = cmd.slice(start).trim();
  if (tailLive) segments.push({ live: tailLive, raw: tailRaw });

  return segments;
}

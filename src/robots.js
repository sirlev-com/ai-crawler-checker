// robots.txt parsing and matching, following RFC 9309 and Google's documented behavior
// where the RFC leaves room.
// https://www.rfc-editor.org/rfc/rfc9309
// https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt

// Google stops reading after 500 KiB; so do we.
export const MAX_ROBOTS_BYTES = 500 * 1024;

/**
 * Parse robots.txt text into groups of user agents and rules.
 * User-agent lines belong to the same group until an Allow or Disallow line appears,
 * so other records between them (Crawl-delay, Sitemap, unknown lines) don't split a group.
 */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let inAgentLines = false;
  for (const raw of String(text).slice(0, MAX_ROBOTS_BYTES).split(/\r\n|\r|\n/)) {
    const line = raw.split('#')[0].trim();
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!inAgentLines || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      const token = productToken(value);
      if (token) current.agents.push(token);
      inAgentLines = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (current) current.rules.push({ type: key, path: value });
      inAgentLines = false;
    } else if (key === 'sitemap') {
      sitemaps.push(value);
    }
  }
  return { groups, sitemaps };
}

// "GPTBot/1.2 (+https://...)" and "GPTBot;" both become "gptbot".
// The product token is the leading run of letters, "_" and "-" (RFC 9309 section 2.2.1).
function productToken(value) {
  if (value.startsWith('*')) return '*';
  const m = value.match(/^[A-Za-z_-]+/);
  return m ? m[0].toLowerCase() : '';
}

const UNRESERVED = /[A-Za-z0-9\-._~]/;

/**
 * Bring a path or rule into one canonical form so equal URLs compare equal:
 * escapes of unreserved characters are decoded ("%7E" to "~"), other escapes are
 * upper-cased ("%2f" to "%2F", and "%2A" stays a literal, never a wildcard), and
 * non-ASCII characters are UTF-8 percent-encoded ("ü" to "%C3%BC").
 * A malformed escape is left as it is and does not affect the rest.
 */
export function normalizePath(s) {
  return String(s)
    .replace(/%([0-9A-Fa-f]{2})/g, (_, hex) => {
      const ch = String.fromCharCode(parseInt(hex, 16));
      return UNRESERVED.test(ch) ? ch : `%${hex.toUpperCase()}`;
    })
    .replace(/[^\x00-\x7F]+/g, m => {
      try { return encodeURIComponent(m); } catch { return m; }
    });
}

// Match without regular expressions: track every position in the path the pattern could have
// reached so far. Runs in O(pattern x path) time, so a hostile robots.txt with patterns like
// "/*a*a*a*a...b" can't stall the process the way a backtracking regex would.
function ruleMatches(pattern, path) {
  if (pattern === '') return false;
  let positions = [0];
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '$' && i === pattern.length - 1) return positions.includes(path.length);
    if (ch === '*') {
      const from = positions[0];
      positions = [];
      for (let p = from; p <= path.length; p++) positions.push(p);
      continue;
    }
    const next = [];
    for (const p of positions) if (p < path.length && path[p] === ch) next.push(p + 1);
    if (!next.length) return false;
    positions = next;
  }
  return true;
}

/**
 * Decide whether a user agent may fetch a path.
 * Groups that name the bot win over "*". All matching groups are merged.
 * The longest matching rule wins; on a tie, Allow wins.
 * Returns { allowed, via: 'named' | 'star' | 'none', rule }.
 */
export function robotsVerdict(parsed, userAgent, path = '/') {
  const name = productToken(userAgent);
  const named = parsed.groups.filter(g => g.agents.includes(name));
  const star = parsed.groups.filter(g => g.agents.includes('*'));
  const used = named.length ? named : star;
  const target = normalizePath(path);
  let best = null;
  for (const rule of used.flatMap(g => g.rules)) {
    const pattern = normalizePath(rule.path);
    if (!ruleMatches(pattern, target)) continue;
    if (!best || pattern.length > best.length || (pattern.length === best.length && rule.type === 'allow')) {
      best = { ...rule, length: pattern.length };
    }
  }
  return {
    allowed: !best || best.type === 'allow',
    via: named.length ? 'named' : star.length ? 'star' : 'none',
    rule: best ? `${best.type === 'allow' ? 'Allow' : 'Disallow'}: ${best.path}` : null,
  };
}

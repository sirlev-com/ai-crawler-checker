// robots.txt parsing and matching, following RFC 9309.
// https://www.rfc-editor.org/rfc/rfc9309

/**
 * Parse robots.txt text into groups of user agents and rules.
 * Consecutive User-agent lines share one group. Sitemap lines are collected separately.
 */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text).split(/\r\n|\r|\n/)) {
    const line = raw.split('#')[0].trim();
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(productToken(value));
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (current) current.rules.push({ type: key, path: value });
      lastWasAgent = false;
    } else if (key === 'sitemap') {
      sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

// "GPTBot/1.2 (+https://...)" becomes "gptbot". RFC 9309 matches on the product token only.
function productToken(value) {
  return value.split(/[\/\s]/)[0].toLowerCase();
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

function decodePercent(path) {
  try { return decodeURI(path); } catch { return path; }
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
  const target = decodePercent(path);
  let best = null;
  for (const rule of used.flatMap(g => g.rules)) {
    if (!ruleMatches(decodePercent(rule.path), target)) continue;
    const length = rule.path.length;
    if (!best || length > best.length || (length === best.length && rule.type === 'allow')) {
      best = { ...rule, length };
    }
  }
  return {
    allowed: !best || best.type === 'allow',
    via: named.length ? 'named' : star.length ? 'star' : 'none',
    rule: best ? `${best.type === 'allow' ? 'Allow' : 'Disallow'}: ${best.path}` : null,
  };
}

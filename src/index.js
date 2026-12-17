import { BOTS } from './bots.js';
import { parseRobots, robotsVerdict, normalizePath, MAX_ROBOTS_BYTES } from './robots.js';

export { BOTS, parseRobots, robotsVerdict, normalizePath };

const UA = 'ai-crawler-checker (+https://github.com/sirlev-com/ai-crawler-checker)';

/**
 * Read a domain or URL the way a user types it.
 * "example.com", "www.example.com/blog/post" and "http://example.com/x?y=1" all work.
 * robots.txt is per host and per scheme, so both are kept exactly as given (https if none).
 * Returns { origin, host, path } or null if it is not a public hostname.
 */
export function parseTarget(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const host = url.hostname.replace(/\.$/, '');
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(host)) return null;
  return { origin: `${url.protocol}//${url.host}`, host, path: url.pathname + url.search };
}

/** Check robots.txt text you already have. No network. */
export function checkRobotsText(text, { path = '/', bots = BOTS } = {}) {
  const parsed = parseRobots(text);
  return {
    path,
    sitemaps: parsed.sitemaps,
    bots: bots.map(b => ({ ...b, ...robotsVerdict(parsed, b.ua, path) })),
  };
}

// Every bot marked unknown: we could not read the rules, so we don't claim either way.
const unknown = (bots, path, reason) => ({ path, sitemaps: [], bots: bots.map(b => ({ ...b, allowed: null, via: 'none', rule: reason })) });

/**
 * Fetch <origin>/robots.txt and check every AI user agent against it.
 * `allowed` is true or false when the rules could be read, and null when they could not
 * (network error, or the server refused this checker with 401, 403 or 429).
 */
export async function checkDomain(input, { path, timeout = 12000, bots = BOTS } = {}) {
  const target = parseTarget(input);
  if (!target) throw new Error(`Not a domain or URL: ${input}`);
  const checkPath = path || target.path || '/';
  const url = `${target.origin}/robots.txt`;
  const base = { domain: target.host, url };
  let status;
  let text;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
    status = res.status;
    text = (await res.text()).slice(0, MAX_ROBOTS_BYTES);
  } catch (err) {
    const error = err.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH_FAILED';
    return { ...base, found: false, error, ...unknown(bots, checkPath, `robots.txt not reachable (${error})`) };
  }
  // RFC 9309 section 2.3.1.4: a server error means crawlers assume a full disallow.
  if (status >= 500) {
    return { ...base, status, found: false, unreachable: true, path: checkPath, sitemaps: [], bots: bots.map(b => ({ ...b, allowed: false, via: 'none', rule: `Server error ${status}` })) };
  }
  // 401, 403 and 429 usually mean the server refused this checker, not that there are no rules.
  if ([401, 403, 429].includes(status)) {
    return { ...base, status, found: false, refused: true, ...unknown(bots, checkPath, `robots.txt answered ${status}`) };
  }
  // RFC 9309 section 2.3.1.3: any other 4xx means no restrictions.
  const looksLikeRobots = status >= 200 && status < 300 && !/^\s*</.test(text) && /user-agent|allow|sitemap/i.test(text);
  return { ...base, status, found: looksLikeRobots, ...checkRobotsText(looksLikeRobots ? text : '', { path: checkPath, bots }) };
}

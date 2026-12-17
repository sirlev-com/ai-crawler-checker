import { BOTS } from './bots.js';
import { parseRobots, robotsVerdict } from './robots.js';

export { BOTS, parseRobots, robotsVerdict };

const UA = 'ai-crawler-checker (+https://github.com/sirlev-com/ai-crawler-checker)';

/** Turn "https://www.Example.com/page" into "example.com". Returns null for anything that is not a domain. */
export function normalizeDomain(input) {
  let s = String(input || '').trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
  if (s.startsWith('www.')) s = s.slice(4);
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) return null;
  return s;
}

/** Check robots.txt text you already have. No network. */
export function checkRobotsText(text, { path = '/', bots = BOTS } = {}) {
  const parsed = parseRobots(text);
  return {
    sitemaps: parsed.sitemaps,
    bots: bots.map(b => ({ ...b, ...robotsVerdict(parsed, b.ua, path) })),
  };
}

/** Fetch https://<domain>/robots.txt and check every AI user agent against it. */
export async function checkDomain(input, { path = '/', timeout = 12000, bots = BOTS } = {}) {
  const domain = normalizeDomain(input);
  if (!domain) throw new Error(`Not a domain: ${input}`);
  const url = `https://${domain}/robots.txt`;
  let status = null;
  let text = '';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
    status = res.status;
    text = await res.text();
  } catch (err) {
    return { domain, url, found: false, error: err.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH_FAILED', ...checkRobotsText('', { path, bots }) };
  }
  // RFC 9309: a 5xx means crawlers should assume full disallow. A 4xx means no restrictions,
  // but 401, 403 and 429 usually mean the server refused this checker, not that the file is missing.
  if (status >= 500) {
    return { domain, url, status, found: false, unreachable: true, sitemaps: [], bots: bots.map(b => ({ ...b, allowed: false, via: 'none', rule: `Server error ${status}` })) };
  }
  const refused = [401, 403, 429].includes(status);
  const looksLikeRobots = status >= 200 && status < 300 && !/^\s*</.test(text) && /user-agent|allow|sitemap/i.test(text);
  return { domain, url, status, found: looksLikeRobots, ...(refused ? { refused } : {}), ...checkRobotsText(looksLikeRobots ? text : '', { path, bots }) };
}

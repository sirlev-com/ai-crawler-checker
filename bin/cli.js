#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { checkDomain, checkRobotsText } from '../src/index.js';

const HELP = `Usage
  npx ai-crawler-checker <domain> [--path /some/page] [--json]
  npx ai-crawler-checker <https://domain/some/page> [--json]
  npx ai-crawler-checker --file robots.txt [--path /some/page] [--json]

Shows which AI crawlers your robots.txt allows or blocks, and the rule that decides each one.

Online version with server checks: https://sirlev.com/tools/ai-crawler-checker/`;

const args = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  return value && !value.startsWith('--') ? value : '';
};
const json = args.includes('--json');
const file = flag('--file');
const target = args.find((a, i) => !a.startsWith('-') && !['--path', '--file'].includes(args[i - 1]));

// A full URL as the target ("https://example.com/blog/post") sets the path too.
const urlPath = (() => {
  if (!target || !/^https?:\/\//i.test(target)) return undefined;
  try { const u = new URL(target); return u.pathname + u.search; } catch { return undefined; }
})();
const pathFlag = flag('--path');
const path = pathFlag || urlPath || '/';

// Exit by setting process.exitCode, never process.exit(), so open sockets close cleanly on Windows.
if (args.includes('--help') || args.includes('-h') || (!target && !file)) {
  console.log(HELP);
  process.exitCode = target || file ? 0 : 1;
} else if (pathFlag === '' || file === '') {
  console.error(`${pathFlag === '' ? '--path' : '--file'} needs a value.`);
  process.exitCode = 1;
} else if (!path.startsWith('/')) {
  // Git Bash on Windows rewrites "/blog/" to "C:/Program Files/Git/blog/" before we see it.
  console.error(`--path must start with "/", got "${path}".${/^[a-z]:[\\/]/i.test(path) ? ' In Git Bash, pass the full URL instead, or set MSYS_NO_PATHCONV=1.' : ''}`);
  process.exitCode = 1;
} else {
  try {
    const result = file
      ? { domain: file, found: true, ...checkRobotsText(await readFile(file, 'utf8'), { path }) }
      : await checkDomain(target, { path });
    if (json) console.log(JSON.stringify(result, null, 2));
    else printTable(result);
  } catch (err) {
    console.error(err.code === 'ENOENT' ? `File not found: ${file}` : err.message);
    process.exitCode = 1;
  }
}

function printTable(result) {
  const tty = process.stdout.isTTY && !process.env.NO_COLOR;
  const paint = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
  const ok = s => paint(32, s), bad = s => paint(31, s), dim = s => paint(2, s);

  console.log(`\n${result.domain}  ${dim(`path ${path}`)}`);
  if (result.error) console.log(bad(`Could not fetch robots.txt (${result.error}). Every bot is allowed by default.`));
  else if (result.unreachable) console.log(bad(`robots.txt answered ${result.status}. Crawlers treat a server error as a full block.`));
  else if (result.refused) console.log(bad(`robots.txt answered ${result.status} to this checker, so it could not be read. Real crawlers may get the file; open ${result.url} in a browser to see it.`));
  else if (!result.found) console.log(dim(`No robots.txt found${result.status ? ` (HTTP ${result.status})` : ''}. Every bot is allowed by default.`));
  console.log('');

  const width = Math.max(...result.bots.map(b => b.ua.length));
  const labels = { search: 'AI search', user: 'User fetch', training: 'Training' };
  for (const role of ['search', 'user', 'training']) {
    console.log(dim(labels[role]));
    for (const b of result.bots.filter(x => x.role === role)) {
      const state = result.refused ? dim('unknown') : b.allowed ? ok('allowed') : bad('blocked');
      const why = result.refused ? 'robots.txt not readable' : b.rule ? `${b.rule}${b.via === 'star' ? ' (from User-agent: *)' : ''}` : 'no matching rule';
      console.log(`  ${b.ua.padEnd(width)}  ${state}  ${dim(why)}`);
    }
    console.log('');
  }

  const blockedSearch = result.bots.filter(b => b.role === 'search' && !b.allowed).map(b => b.ua);
  if (blockedSearch.length) console.log(bad(`AI search is blocked for ${blockedSearch.join(', ')}. Those bots decide if you can be cited in AI answers.\n`));
  console.log(dim('Server, CDN and JavaScript checks: https://sirlev.com/tools/ai-crawler-checker/\n'));
}

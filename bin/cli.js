#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { checkDomain, checkRobotsText, parseTarget } from '../src/index.js';

const HELP = `Usage
  npx ai-crawler-checker <domain or URL> [--path /some/page] [--json]
  npx ai-crawler-checker --file robots.txt [--path /some/page] [--json]

Shows which AI crawlers your robots.txt allows or blocks, and the rule that decides each one.
A URL with a path ("example.com/blog/post") checks that page.

Exit codes
  0  robots.txt was read (or there is none)
  1  bad arguments
  2  robots.txt could not be read, so the result is unknown

Online version with server checks: https://sirlev.com/tools/ai-crawler-checker/`;

// Accept "--path /x" and "--path=/x". Returns undefined when absent, '' when given without a value.
const args = process.argv.slice(2);
const flag = name => {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name) { const v = args[i + 1]; return v && !v.startsWith('--') ? v : ''; }
    if (args[i].startsWith(`${name}=`)) return args[i].slice(name.length + 1);
  }
  return undefined;
};
const VALUE_FLAGS = ['--path', '--file'];
const json = args.includes('--json');
const file = flag('--file');
const pathFlag = flag('--path');
const target = args.find((a, i) => !a.startsWith('-') && !VALUE_FLAGS.includes(args[i - 1]));
const unknownFlag = args.find(a => a.startsWith('-') && !['--json', '--help', '-h'].includes(a) && !VALUE_FLAGS.some(f => a === f || a.startsWith(`${f}=`)));

// Exit by setting process.exitCode, never process.exit(), so open sockets close cleanly on Windows.
function fail(message) { console.error(message); process.exitCode = 1; }

if (args.includes('--help') || args.includes('-h')) {
  console.log(HELP);
} else if (!target && file === undefined) {
  console.log(HELP);
  process.exitCode = 1;
} else if (unknownFlag) {
  fail(`Unknown option: ${unknownFlag}`);
} else if (pathFlag === '' || file === '') {
  fail(`${pathFlag === '' ? '--path' : '--file'} needs a value.`);
} else if (pathFlag !== undefined && !pathFlag.startsWith('/')) {
  // Git Bash on Windows rewrites "/blog/" to "C:/Program Files/Git/blog/" before we see it.
  fail(`--path must start with "/", got "${pathFlag}".${/^[a-z]:[\\/]/i.test(pathFlag) ? ' In Git Bash, put the path in the URL instead (example.com/blog/), or set MSYS_NO_PATHCONV=1.' : ''}`);
} else if (target && !file && !parseTarget(target)) {
  fail(`Not a domain or URL: ${target}`);
} else {
  try {
    const result = file !== undefined
      ? { domain: file, found: true, ...checkRobotsText(await readFile(file, 'utf8'), { path: pathFlag || '/' }) }
      : await checkDomain(target, { path: pathFlag });
    if (json) console.log(JSON.stringify(result, null, 2));
    else printTable(result);
    if (result.error || result.refused) process.exitCode = 2;
  } catch (err) {
    fail(err.code === 'ENOENT' ? `File not found: ${file}` : err.message);
  }
}

function printTable(result) {
  const tty = process.stdout.isTTY && !process.env.NO_COLOR;
  const paint = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
  const ok = s => paint(32, s), bad = s => paint(31, s), dim = s => paint(2, s);

  console.log(`\n${result.domain}  ${dim(`path ${result.path}`)}`);
  if (result.error) console.log(bad(`Could not reach ${result.url} (${result.error}), so the result is unknown. Check the domain and try again.`));
  else if (result.refused) console.log(bad(`robots.txt answered ${result.status} to this checker, so it could not be read. Real crawlers may get the file; open ${result.url} in a browser to see it.`));
  else if (result.unreachable) console.log(bad(`robots.txt answered ${result.status}. Crawlers treat a server error as a full block.`));
  else if (!result.found && result.status >= 200 && result.status < 300) console.log(dim('robots.txt has no rules. Every bot is allowed by default.'));
  else if (!result.found) console.log(dim(`No robots.txt found${result.status ? ` (HTTP ${result.status})` : ''}. Every bot is allowed by default.`));
  console.log('');

  const width = Math.max(...result.bots.map(b => b.ua.length));
  const labels = { search: 'AI search', user: 'User fetch', training: 'Training' };
  for (const role of ['search', 'user', 'training']) {
    console.log(dim(labels[role]));
    for (const b of result.bots.filter(x => x.role === role)) {
      const state = b.allowed === null ? dim('unknown') : b.allowed ? ok('allowed') : bad('blocked');
      const why = b.allowed === null ? 'robots.txt not readable' : b.rule ? `${b.rule}${b.via === 'star' ? ' (from User-agent: *)' : ''}` : 'no matching rule';
      console.log(`  ${b.ua.padEnd(width)}  ${state}  ${dim(why)}`);
    }
    console.log('');
  }

  const blockedSearch = result.bots.filter(b => b.role === 'search' && b.allowed === false).map(b => b.ua);
  if (blockedSearch.length) console.log(bad(`AI search is blocked for ${blockedSearch.join(', ')}. Those bots decide if you can be cited in AI answers.\n`));
  console.log(dim('Server, CDN and JavaScript checks: https://sirlev.com/tools/ai-crawler-checker/\n'));
}

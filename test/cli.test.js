import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
let dir, robots;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acc-'));
  robots = join(dir, 'robots.txt');
  await writeFile(robots, 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\n');
});
after(() => rm(dir, { recursive: true, force: true }));

const run = (...args) => new Promise(resolve => {
  execFile(process.execPath, [CLI, ...args], { env: { ...process.env, NO_COLOR: '1', MSYS_NO_PATHCONV: '1' } }, (err, stdout, stderr) => {
    resolve({ code: err ? err.code : 0, stdout, stderr });
  });
});

test('--file prints a table with the deciding rule', async () => {
  const r = await run('--file', robots);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /GPTBot\s+blocked\s+Disallow: \//);
  assert.match(r.stdout, /OAI-SearchBot\s+allowed/);
});

test('--file with --path and --json', async () => {
  const r = await run('--file', robots, '--path', '/private/x', '--json');
  const j = JSON.parse(r.stdout);
  assert.equal(j.bots.find(b => b.ua === 'OAI-SearchBot').allowed, false);
  assert.equal(j.bots.find(b => b.ua === 'OAI-SearchBot').rule, 'Disallow: /private/');
});

test('no arguments prints help and exits 1', async () => {
  const r = await run();
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Usage/);
});

test('--help exits 0', async () => {
  const r = await run('--help');
  assert.equal(r.code, 0);
});

test('missing file is a clear error', async () => {
  const r = await run('--file', join(dir, 'nope.txt'));
  assert.equal(r.code, 1);
  assert.match(r.stderr, /File not found/);
});

test('--path without a value is an error', async () => {
  const r = await run('--file', robots, '--path');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--path needs a value/);
});

test('--path that is not a URL path is an error', async () => {
  const r = await run('--file', robots, '--path', 'C:/Program Files/Git/blog/');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /must start with "\/"/);
});

test('a non-domain target is an error', async () => {
  const r = await run('not_a_domain');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Not a domain or URL/);
});

test('-h exits 0', async () => {
  assert.equal((await run('-h')).code, 0);
});

test('--path=value form works and the path is in JSON', async () => {
  const r = await run('--file', robots, '--path=/private/x', '--json');
  const j = JSON.parse(r.stdout);
  assert.equal(j.path, '/private/x');
  assert.equal(j.bots.find(b => b.ua === 'OAI-SearchBot').allowed, false);
});

test('unknown option is an error', async () => {
  const r = await run('--file', robots, '--pth', '/x');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Unknown option: --pth/);
});

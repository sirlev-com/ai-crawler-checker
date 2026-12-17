import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkDomain } from '../src/index.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function stub(status, body, onRequest) {
  globalThis.fetch = async (url, init) => {
    onRequest?.(url, init);
    return new Response(body, { status });
  };
}
const bot = (r, ua) => r.bots.find(b => b.ua === ua);

test('200 with rules is read', async () => {
  stub(200, 'User-agent: GPTBot\nDisallow: /');
  const r = await checkDomain('example.com');
  assert.equal(r.found, true);
  assert.equal(bot(r, 'GPTBot').allowed, false);
  assert.equal(bot(r, 'OAI-SearchBot').allowed, true);
});

test('requests https://<domain>/robots.txt with its own user agent', async () => {
  let seen;
  stub(200, 'User-agent: *\nDisallow:', (url, init) => { seen = { url, ua: init.headers['User-Agent'] }; });
  await checkDomain('https://www.Example.com/some/page');
  assert.equal(seen.url, 'https://www.example.com/robots.txt');
  assert.match(seen.ua, /ai-crawler-checker/);
});

test('404 means no robots.txt, everything allowed', async () => {
  stub(404, 'Not found');
  const r = await checkDomain('example.com');
  assert.equal(r.found, false);
  assert.equal(r.refused, undefined);
  assert.ok(r.bots.every(b => b.allowed));
});

test('403 is reported as refused, not as missing', async () => {
  stub(403, 'Forbidden');
  const r = await checkDomain('example.com');
  assert.equal(r.found, false);
  assert.equal(r.refused, true);
  assert.ok(r.bots.every(b => b.allowed === null));
});

test('429 is reported as refused', async () => {
  stub(429, 'Slow down');
  assert.equal((await checkDomain('example.com')).refused, true);
});

test('5xx is treated as a full block', async () => {
  stub(503, 'Unavailable');
  const r = await checkDomain('example.com');
  assert.equal(r.unreachable, true);
  assert.ok(r.bots.every(b => !b.allowed));
});

test('an HTML page served at /robots.txt is not parsed as rules', async () => {
  stub(200, '<!doctype html><html><body>User-agent: GPTBot Disallow: /</body></html>');
  const r = await checkDomain('example.com');
  assert.equal(r.found, false);
  assert.ok(r.bots.every(b => b.allowed));
});

test('network failure returns an error instead of throwing', async () => {
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  const r = await checkDomain('example.com');
  assert.equal(r.error, 'FETCH_FAILED');
  assert.ok(r.bots.every(b => b.allowed === null), 'unreachable must not look allowed');
});

test('timeout is reported as TIMEOUT', async () => {
  globalThis.fetch = async () => { const e = new Error('timed out'); e.name = 'TimeoutError'; throw e; };
  assert.equal((await checkDomain('example.com')).error, 'TIMEOUT');
});

test('a non-domain throws before any request', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; };
  await assert.rejects(checkDomain('localhost'), /Not a domain or URL/);
  assert.equal(called, false);
});

test('the path option is applied', async () => {
  stub(200, 'User-agent: *\nDisallow: /private/');
  const r = await checkDomain('example.com', { path: '/private/x' });
  assert.equal(bot(r, 'GPTBot').allowed, false);
});

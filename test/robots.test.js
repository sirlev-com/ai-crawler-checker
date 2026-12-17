import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRobots, robotsVerdict } from '../src/robots.js';
import { checkRobotsText, parseTarget } from '../src/index.js';

const v = (txt, ua, path = '/') => robotsVerdict(parseRobots(txt), ua, path);

test('no robots.txt allows everything', () => {
  assert.equal(v('', 'GPTBot').allowed, true);
  assert.equal(v('', 'GPTBot').via, 'none');
});

test('star group applies when the bot is not named', () => {
  const r = v('User-agent: *\nDisallow: /', 'GPTBot');
  assert.equal(r.allowed, false);
  assert.equal(r.via, 'star');
});

test('a named group overrides the star group', () => {
  const txt = 'User-agent: *\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /';
  assert.equal(v(txt, 'OAI-SearchBot').allowed, true);
  assert.equal(v(txt, 'GPTBot').allowed, false);
});

test('user agent matching is case insensitive', () => {
  assert.equal(v('User-agent: gptbot\nDisallow: /', 'GPTBot').allowed, false);
});

test('matching uses the whole product token, not a substring', () => {
  const txt = 'User-agent: bot\nDisallow: /\n\nUser-agent: Claude\nDisallow: /';
  assert.equal(v(txt, 'GPTBot').allowed, true);
  assert.equal(v(txt, 'ClaudeBot').allowed, true);
});

test('version suffix in the group name is ignored', () => {
  assert.equal(v('User-agent: GPTBot/1.2\nDisallow: /', 'GPTBot').allowed, false);
});

test('consecutive user-agent lines share one group', () => {
  const txt = 'User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /';
  assert.equal(v(txt, 'GPTBot').allowed, false);
  assert.equal(v(txt, 'ClaudeBot').allowed, false);
  assert.equal(v(txt, 'PerplexityBot').allowed, true);
});

test('separate groups for the same bot are merged', () => {
  const txt = 'User-agent: GPTBot\nDisallow: /a/\n\nUser-agent: GPTBot\nDisallow: /b/';
  assert.equal(v(txt, 'GPTBot', '/a/x').allowed, false);
  assert.equal(v(txt, 'GPTBot', '/b/x').allowed, false);
  assert.equal(v(txt, 'GPTBot', '/c/').allowed, true);
});

test('longest match wins', () => {
  const txt = 'User-agent: *\nDisallow: /blog/\nAllow: /blog/public/';
  assert.equal(v(txt, 'GPTBot', '/blog/x').allowed, false);
  assert.equal(v(txt, 'GPTBot', '/blog/public/x').allowed, true);
});

test('allow wins a tie', () => {
  assert.equal(v('User-agent: *\nDisallow: /page\nAllow: /page', 'GPTBot', '/page').allowed, true);
});

test('wildcards and end anchors', () => {
  const txt = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /*?sort=';
  assert.equal(v(txt, 'GPTBot', '/files/a.pdf').allowed, false);
  assert.equal(v(txt, 'GPTBot', '/files/a.pdf?x=1').allowed, true);
  assert.equal(v(txt, 'GPTBot', '/shop?sort=price').allowed, false);
});

test('empty disallow allows everything', () => {
  assert.equal(v('User-agent: *\nDisallow:', 'GPTBot').allowed, true);
});

test('comments and blank lines are ignored', () => {
  assert.equal(v('# hi\nUser-agent: GPTBot # training\n\nDisallow: / # all', 'GPTBot').allowed, false);
});

test('sitemaps are collected', () => {
  assert.deepEqual(parseRobots('Sitemap: https://a.com/s.xml\nUser-agent: *\nDisallow:').sitemaps, ['https://a.com/s.xml']);
});

test('checkRobotsText reports every bot with its rule', () => {
  const r = checkRobotsText('User-agent: GPTBot\nDisallow: /');
  const gpt = r.bots.find(b => b.ua === 'GPTBot');
  assert.equal(gpt.allowed, false);
  assert.equal(gpt.rule, 'Disallow: /');
  assert.equal(r.bots.find(b => b.ua === 'OAI-SearchBot').allowed, true);
});

test('parseTarget keeps host and scheme, reads the path', () => {
  assert.deepEqual(parseTarget('https://www.Example.com/path?q=1'), { origin: 'https://www.example.com', host: 'www.example.com', path: '/path?q=1' });
  assert.deepEqual(parseTarget('example.com/blog/post'), { origin: 'https://example.com', host: 'example.com', path: '/blog/post' });
  assert.equal(parseTarget('http://example.com').origin, 'http://example.com');
  assert.equal(parseTarget('münchen.de').host, 'xn--mnchen-3ya.de');
  assert.equal(parseTarget('not a domain'), null);
  assert.equal(parseTarget('localhost'), null);
  assert.equal(parseTarget('ftp://example.com'), null);
});

test('CR only, CRLF and BOM are read', () => {
  assert.equal(v('User-agent: GPTBot\rDisallow: /\r', 'GPTBot').allowed, false);
  assert.equal(v('User-agent: GPTBot\r\nDisallow: /\r\n', 'GPTBot').allowed, false);
  assert.equal(v('\uFEFFUser-agent: GPTBot\nDisallow: /', 'GPTBot').allowed, false);
});

test('an Applebot group does not apply to Applebot-Extended', () => {
  const txt = 'User-agent: Applebot\nAllow: /\n\nUser-agent: Applebot-Extended\nDisallow: /';
  assert.equal(v(txt, 'Applebot-Extended').allowed, false);
  assert.equal(v('User-agent: Applebot\nDisallow: /', 'Applebot-Extended').allowed, true);
});

test('percent encoding is compared decoded', () => {
  assert.equal(v('User-agent: *\nDisallow: /%7Ejoe/', 'GPTBot', '/~joe/x').allowed, false);
  assert.equal(v('User-agent: *\nDisallow: /~joe/', 'GPTBot', '/%7Ejoe/x').allowed, false);
});

test('regex characters in rules are literal', () => {
  assert.equal(v('User-agent: *\nDisallow: /a.b', 'GPTBot', '/axb').allowed, true);
  assert.equal(v('User-agent: *\nDisallow: /a+b(c)', 'GPTBot', '/a+b(c)').allowed, false);
  assert.equal(v('User-agent: *\nDisallow: /a$b', 'GPTBot', '/a$b').allowed, false);
});

test('a hostile wildcard pattern finishes quickly', () => {
  const txt = 'User-agent: *\nDisallow: /' + '*a'.repeat(40) + 'b';
  const start = Date.now();
  assert.equal(v(txt, 'GPTBot', '/' + 'a'.repeat(5000)).allowed, true);
  assert.ok(Date.now() - start < 1000);
});

test('lines other than Allow and Disallow do not split a user-agent block', () => {
  const txt = 'User-agent: GPTBot\nCrawl-delay: 10\nUser-agent: ClaudeBot\nDisallow: /';
  assert.equal(v(txt, 'GPTBot').allowed, false);
  assert.equal(v(txt, 'ClaudeBot').allowed, false);
});

test('a rule line still ends the user-agent block', () => {
  const txt = 'User-agent: GPTBot\nDisallow: /a/\nUser-agent: ClaudeBot\nDisallow: /';
  assert.equal(v(txt, 'GPTBot', '/b/').allowed, true);
});

test('product token stops at the first non-token character', () => {
  assert.equal(v('User-agent: GPTBot;\nDisallow: /', 'GPTBot').allowed, false);
});

test('an escaped asterisk is a literal, not a wildcard', () => {
  assert.equal(v('User-agent: *\nDisallow: /a%2Ab', 'GPTBot', '/aXXb').allowed, true);
  assert.equal(v('User-agent: *\nDisallow: /a%2Ab', 'GPTBot', '/a%2ab').allowed, false);
});

test('encoded and raw forms of one path have equal length, so Allow wins the tie', () => {
  assert.equal(v('User-agent: *\nDisallow: /%C3%BC\nAllow: /ü', 'GPTBot', '/ü').allowed, true);
});

test('one malformed escape does not stop decoding the rest', () => {
  assert.equal(v('User-agent: *\nDisallow: /café', 'GPTBot', '/caf%C3%A9/%E0%A4%A').allowed, false);
});

test('escape hex case does not matter', () => {
  assert.equal(v('User-agent: *\nDisallow: /a%2fb', 'GPTBot', '/a%2Fb').allowed, false);
});

test('rules past 500 KiB are ignored', () => {
  const txt = 'User-agent: *\nDisallow: /a\n' + '#'.repeat(500 * 1024) + '\nDisallow: /b';
  assert.equal(v(txt, 'GPTBot', '/a').allowed, false);
  assert.equal(v(txt, 'GPTBot', '/b').allowed, true);
});

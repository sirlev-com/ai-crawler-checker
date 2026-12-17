# ai-crawler-checker

See which AI crawlers your robots.txt lets in, and the exact rule that decides each one.

```
npx ai-crawler-checker yoursite.com
```

```
yoursite.com  path /

AI search
  OAI-SearchBot       allowed  Allow: / (from User-agent: *)
  Claude-SearchBot    blocked  Disallow: /
  PerplexityBot       allowed  no matching rule

User fetch
  ChatGPT-User        allowed  no matching rule
  ...

Training
  GPTBot              blocked  Disallow: /
  ClaudeBot           blocked  Disallow: /
  ...
```

No dependencies. Node 20 or newer.

## Why

Most sites block AI crawlers by accident or by copying a list without knowing what each bot does. The bots fall into three groups, and blocking each one has a different cost.

| Group | Bots | Block it and |
|---|---|---|
| AI search | OAI-SearchBot, Claude-SearchBot, PerplexityBot | you can't be cited in AI search answers |
| User fetch | ChatGPT-User, Claude-User, Perplexity-User | assistants can't open your page when a user asks about it |
| Training | GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot, meta-externalagent | your content stays out of future model training |

A common, deliberate setup is to block training and keep AI search open.

## Usage

```
npx ai-crawler-checker example.com
npx ai-crawler-checker example.com/blog/some-post
npx ai-crawler-checker http://www.example.com
npx ai-crawler-checker example.com --path /blog/some-post
npx ai-crawler-checker example.com --json
npx ai-crawler-checker --file ./robots.txt
```

A URL with a path checks that page. The host and scheme are used exactly as given, because robots.txt applies per host: `www.example.com` and `example.com` can have different files. `--path` sets the page for a bare domain; in Git Bash on Windows put the path in the URL instead, because Git Bash rewrites arguments that start with `/`. `--file` reads a local robots.txt, useful before you deploy a change. `--json` prints machine readable output.

Exit code 0 means robots.txt was read (or there is none), 1 means bad arguments, and 2 means robots.txt could not be read, so the result is unknown.

## As a library

```js
import { checkDomain, checkRobotsText, robotsVerdict, parseRobots, BOTS } from 'ai-crawler-checker';

const result = await checkDomain('example.com');
// bot.allowed is true, false, or null when robots.txt could not be read
for (const bot of result.bots) console.log(bot.ua, bot.allowed, bot.rule);

const offline = checkRobotsText('User-agent: GPTBot\nDisallow: /', { path: '/' });

const verdict = robotsVerdict(parseRobots(text), 'OAI-SearchBot', '/pricing');
// { allowed: true, via: 'star', rule: 'Allow: /' }
```

## How rules are read

The parser follows [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309), the robots.txt standard.

- A group that names the bot overrides the `User-agent: *` group. Groups that name the same bot are merged.
- Consecutive `User-agent` lines share one group until an `Allow` or `Disallow` line, so a `Crawl-delay` between them does not split it (Google reads it the same way).
- User agents match on the whole product token, case insensitive. A group for `Applebot` does not apply to `Applebot-Extended`.
- The longest matching rule wins. On a tie, `Allow` wins.
- `*` matches any characters and `$` anchors the end of the path. An escaped `%2A` is a literal asterisk.
- Paths and rules are compared in one normalized form, so `/~joe`, `/%7Ejoe` and `/%7ejoe` are the same path, and `/ü` equals `/%C3%BC`.
- Only the first 500 KiB of the file is read, like Google.
- A missing robots.txt (404 and other 4xx) allows everything. A server error (5xx) is treated as a full block, as the standard says.
- 401, 403 and 429 usually mean the server refused this checker, so every bot is reported as unknown (`allowed: null`) instead of allowed. The same goes for network errors and timeouts.

## What this does not check

robots.txt is only one layer. A bot can be allowed in robots.txt and still be stopped by a CDN or firewall, and some user fetchers such as ChatGPT-User may not follow robots.txt at all. AI crawlers also don't run JavaScript, so a page that only renders client side can be allowed and still look empty to them.

The [online AI crawler checker](https://sirlev.com/tools/ai-crawler-checker/) runs those server checks too: it requests your homepage as a browser and as GPTBot, compares the answers, and counts how many words are readable without JavaScript.

## Bots covered

| User agent | Company | Docs |
|---|---|---|
| GPTBot | OpenAI | [docs](https://developers.openai.com/api/docs/bots), [guide](https://sirlev.com/ai-crawlers/gptbot/) |
| OAI-SearchBot | OpenAI | [docs](https://developers.openai.com/api/docs/bots), [guide](https://sirlev.com/ai-crawlers/oai-searchbot/) |
| ChatGPT-User | OpenAI | [docs](https://developers.openai.com/api/docs/bots), [guide](https://sirlev.com/ai-crawlers/chatgpt-user/) |
| ClaudeBot | Anthropic | [docs](https://support.claude.com/en/articles/8896518), [guide](https://sirlev.com/ai-crawlers/claudebot/) |
| Claude-SearchBot | Anthropic | [docs](https://support.claude.com/en/articles/8896518) |
| Claude-User | Anthropic | [docs](https://support.claude.com/en/articles/8896518) |
| PerplexityBot | Perplexity | [docs](https://docs.perplexity.ai/guides/bots) |
| Perplexity-User | Perplexity | [docs](https://docs.perplexity.ai/guides/bots) |
| Google-Extended | Google | [docs](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers) |
| Applebot-Extended | Apple | [docs](https://support.apple.com/en-us/119829) |
| CCBot | Common Crawl | [docs](https://commoncrawl.org/ccbot) |
| meta-externalagent | Meta | [docs](https://developers.facebook.com/docs/sharing/webmasters/web-crawlers) |

Missing a bot? Open an issue or a pull request that adds it to `src/bots.js` with a link to the company's own documentation.

## Tests

```
npm test
```

## License

MIT. Made by [Sirlev](https://sirlev.com), an AI SEO agency.

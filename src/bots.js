// AI user agents and what each one controls.
// role: "search" decides if you can be cited in AI answers,
//       "user" fetches a page when a person asks about it,
//       "training" collects content for future models.
export const BOTS = [
  { ua: 'GPTBot', owner: 'OpenAI', role: 'training', note: 'Collects data to train OpenAI models', docs: 'https://developers.openai.com/api/docs/bots' },
  { ua: 'OAI-SearchBot', owner: 'OpenAI', role: 'search', note: 'Decides if you can appear in ChatGPT search answers', docs: 'https://developers.openai.com/api/docs/bots' },
  { ua: 'ChatGPT-User', owner: 'OpenAI', role: 'user', note: 'Fetches a page when a ChatGPT user asks for it', docs: 'https://developers.openai.com/api/docs/bots' },
  { ua: 'ClaudeBot', owner: 'Anthropic', role: 'training', note: 'Collects data to train Claude models', docs: 'https://support.claude.com/en/articles/8896518' },
  { ua: 'Claude-SearchBot', owner: 'Anthropic', role: 'search', note: 'Indexes pages for Claude search answers', docs: 'https://support.claude.com/en/articles/8896518' },
  { ua: 'Claude-User', owner: 'Anthropic', role: 'user', note: 'Fetches a page when a Claude user asks for it', docs: 'https://support.claude.com/en/articles/8896518' },
  { ua: 'PerplexityBot', owner: 'Perplexity', role: 'search', note: 'Indexes pages for Perplexity answers', docs: 'https://docs.perplexity.ai/guides/bots' },
  { ua: 'Perplexity-User', owner: 'Perplexity', role: 'user', note: 'Fetches a page when a Perplexity user asks for it', docs: 'https://docs.perplexity.ai/guides/bots' },
  { ua: 'Google-Extended', owner: 'Google', role: 'training', note: 'Controls Gemini training and grounding, not Google Search', docs: 'https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers' },
  { ua: 'Applebot-Extended', owner: 'Apple', role: 'training', note: 'Controls Apple Intelligence training', docs: 'https://support.apple.com/en-us/119829' },
  { ua: 'CCBot', owner: 'Common Crawl', role: 'training', note: 'Open dataset many AI models are trained on', docs: 'https://commoncrawl.org/ccbot' },
  { ua: 'meta-externalagent', owner: 'Meta', role: 'training', note: 'Collects data for Meta AI', docs: 'https://developers.facebook.com/docs/sharing/webmasters/web-crawlers' },
];

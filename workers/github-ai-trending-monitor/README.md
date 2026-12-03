# GitHub AI Trending Monitor

Cloudflare Worker that reads GitHub's global daily, weekly, and monthly Trending pages, keeps every AI or AI-productizable project, adds a practical SEO/site-building recommendation, and sends separate daily/weekly/monthly cards to Feishu every day at 07:00 Asia/Shanghai.

## Secrets

Configure secrets without writing them to `wrangler.toml`:

```bash
pnpm exec wrangler secret put FEISHU_WEBHOOK_URL --config workers/github-ai-trending-monitor/wrangler.toml
pnpm exec wrangler secret put MANUAL_TRIGGER_TOKEN --config workers/github-ai-trending-monitor/wrangler.toml
```

## Verify and deploy

```bash
node --test workers/github-ai-trending-monitor/report.test.mjs
pnpm exec wrangler deploy --dry-run --config workers/github-ai-trending-monitor/wrangler.toml
pnpm exec wrangler deploy --config workers/github-ai-trending-monitor/wrangler.toml
```

Manual local preview (does not push):

```bash
node workers/github-ai-trending-monitor/run-local.mjs
```

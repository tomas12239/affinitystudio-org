# Apify Demand Monitor

Cloudflare Worker that uses Apify's public Store API to discover concrete paid web-data jobs, rather than treating scraper names as product ideas.

## What it monitors

- New Actors and the full catalog on a rolling cursor.
- `totalRuns`, `totalUsers`, 7/30/90-day users, successful 30-day runs, bookmarks, reviews, pricing, and changes between snapshots.
- User acceleration and real run/user deltas.
- Clear jobs that can become SEO tools: analyzers, finders, trackers, research tools, exporters, and authorized workflow automation.
- High-risk download, watermark-removal, private-data, login-bypass, CAPTCHA-bypass, and adult directions are excluded from Feishu.

## Feishu output

At 06:10 Asia/Shanghai, it sends at most 30 deduplicated demand cards. Every item contains:

- What the Actor actually does.
- Evidence of demand and pricing.
- A consumer-facing site wedge.
- One English keyword and its Chinese meaning.
- A risk note when contact or personal data requires manual review.

The first report is explicitly marked as a baseline. Later reports use measured run and user deltas.

## Deploy

```bash
pnpm exec wrangler kv namespace create apify-demand-monitor-state \
  --config workers/apify-demand-monitor/wrangler.toml

# Replace the KV id in wrangler.toml, then:
pnpm exec wrangler secret put FEISHU_WEBHOOK_URL \
  --config workers/apify-demand-monitor/wrangler.toml
pnpm exec wrangler secret put MANUAL_TRIGGER_TOKEN \
  --config workers/apify-demand-monitor/wrangler.toml

node --test workers/apify-demand-monitor/analysis.test.mjs
pnpm exec wrangler deploy --dry-run \
  --config workers/apify-demand-monitor/wrangler.toml
pnpm exec wrangler deploy \
  --config workers/apify-demand-monitor/wrangler.toml
```

## Endpoints

- `GET /health`: public health check.
- `GET /status`: authorized status.
- `POST /scan`: authorized rolling scan.
- `POST /scan?full=1`: authorized full baseline sweep (about 60 API requests).
- `POST /report?push=1`: authorized scan, analysis, and Feishu push.

# Replicate Demand Monitor

Cloudflare Worker that discovers Replicate models from `sitemap-models.xml`, snapshots public `replicate:run_count` values, detects breakouts, translates model capability into user demand, and sends bilingual SEO/site recommendations to Feishu.

## Behavior

- Every 5 minutes: scan 40 models. A full inventory of roughly 6,100 models is covered in about 13 hours.
- Daily at 06:02 Asia/Shanghai: send one summary plus five detail cards, with no more than fifty decision-ready models.
- Rank by normalized 24-hour run growth first, then acceleration, relative growth, search-term potential, online-tool fit, and finally preferred categories.
- First pass is baseline-only and cannot alert on historical cumulative runs.
- All positive changes stay in KV for later analysis. Feishu only receives a diverse shortlist; weak-signal bulk lists are not pushed.
- The Feishu webhook and manual trigger token are Cloudflare secrets, never source variables.

## Configure and deploy

```bash
pnpm exec wrangler kv namespace create replicate-demand-monitor-state \
  --config workers/replicate-demand-monitor/wrangler.toml

pnpm exec wrangler secret put FEISHU_WEBHOOK_URL \
  --config workers/replicate-demand-monitor/wrangler.toml

pnpm exec wrangler secret put MANUAL_TRIGGER_TOKEN \
  --config workers/replicate-demand-monitor/wrangler.toml

node --test workers/replicate-demand-monitor/analysis.test.mjs
pnpm exec wrangler deploy --dry-run \
  --config workers/replicate-demand-monitor/wrangler.toml

pnpm exec wrangler deploy \
  --config workers/replicate-demand-monitor/wrangler.toml
```

## Endpoints

- `GET /health`: public health check.
- `GET /status`: requires `Authorization: Bearer <MANUAL_TRIGGER_TOKEN>`.
- `POST /scan?batch=24&refresh=1`: authorized manual scan.
- `POST /report?push=1`: authorized manual report and Feishu push.

## Initial thresholds

- Under 1K total runs: estimated 24h increase >= 100 and relative increase >= 20%.
- 1K–100K total runs: estimated 24h increase >= 300 and either 2x acceleration or >= 10% relative increase.
- Over 100K total runs: estimated 24h increase >= 1K with 2x acceleration, or >= 10K per 24h.

These are calibration defaults. Review the first 14 days of observations before treating them as market laws.

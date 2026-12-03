# TikTok SEO Trend Monitor

Daily Cloudflare Worker that looks for TikTok-driven visual trend terms that can become SEO landing pages, such as:

- `remove matcha filter`
- `ai ghost face filter`
- `clay filter online`
- `viral capcut template`

It combines public signals from TikTok Creative Center, Google Suggest, and Google Trends RSS, then pushes Feishu cards with concrete page ideas.

## Why this exists

The target is not to monitor competitor sitemaps after they publish. The target is to detect the earlier pattern:

```text
TikTok visual trend rises
→ users start searching Google for how to make/remove/use it
→ SERP is still thin
→ publish a focused tool/landing page quickly
```

## Setup

Set secrets:

```bash
cd workers/tiktok-seo-trend-monitor
wrangler secret put FEISHU_WEBHOOK_URL
wrangler secret put MANUAL_TRIGGER_TOKEN
```

Paste the Feishu webhook URL when prompted:

```text
https://open.feishu.cn/open-apis/bot/v2/hook/ab541008-a6a3-45bc-8da2-1f56ab6562ee
```

Optional state:

```bash
wrangler kv namespace create TREND_STATE
```

Then uncomment the `kv_namespaces` block in `wrangler.toml` and set the returned id.

## Manual run

```bash
curl -X POST "https://<worker-url>/run" \
  -H "Authorization: Bearer <MANUAL_TRIGGER_TOKEN>"
```

Use `?push=0` for a dry run that does not send Feishu:

```bash
curl -X POST "https://<worker-url>/run?push=0" \
  -H "Authorization: Bearer <MANUAL_TRIGGER_TOKEN>"
```

## Schedule

`30 1 * * *` UTC, which is daily 09:30 in Asia/Shanghai.

## Output fields

Each Feishu item includes:

- trend topic
- evidence sources
- score
- suggested SEO pages and slugs
- user action the page should support
- safety note through risk filtering

## Deploy

```bash
cd workers/tiktok-seo-trend-monitor
wrangler deploy
```

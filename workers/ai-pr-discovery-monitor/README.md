# AI PR discovery monitor

Discovers AI products that have just paid for press-release exposure. It scans the latest newsroom pages from ABNewswire, EIN Presswire, and ACCESS Newswire, extracts promoted external domains, verifies that the destination itself is AI-related, deduplicates syndicated releases, and sends concise Chinese cards to Feishu.

## Local verification

```bash
node --test analysis.test.mjs
pnpm exec wrangler deploy --dry-run --config wrangler.toml
```

## Secrets

- `FEISHU_WEBHOOK_URL`
- `MANUAL_TRIGGER_TOKEN`

The scheduled report runs daily at 06:40 Asia/Shanghai. A successful run always sends a card, including an explicit empty-state card when no new AI websites are found.

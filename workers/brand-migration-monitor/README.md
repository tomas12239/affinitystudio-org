# Brand migration monitor

Cloudflare Worker that builds a deduplicated AI brand inventory from NavTools and Toolify, rolls through official homepages, and reports brand renames, cross-domain redirects, canonical-domain changes, and explicit `formerly` / `is now` statements to Feishu.

The monitor runs once per day at 06:20 Asia/Shanghai. Its daily report is always sent, including a green heartbeat when no migration is found.

Required secrets:

- `FEISHU_WEBHOOK_URL`
- `MANUAL_TRIGGER_TOKEN`

Authorized endpoints:

- `POST /scan?refresh=1`
- `POST /report?push=1&refresh=1`
- `GET /status`

Public endpoint: `GET /health`.

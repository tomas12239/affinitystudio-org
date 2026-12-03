# Hugging Face trend monitor

Daily Cloudflare Worker monitor for:

- newly published Hugging Face models;
- model download and like growth between daily snapshots;
- growth in the number of linked Spaces;
- newly published or fast-rising Spaces.

The Worker sends a Feishu card even when no item crosses the thresholds. Hugging Face downloads are repository file requests, not unique users or API runs.

Secrets:

- `FEISHU_WEBHOOK_URL`
- `MANUAL_TRIGGER_TOKEN`

Schedule: 06:20 Asia/Shanghai (`20 22 * * *` UTC).

Manual endpoints require `Authorization: Bearer <MANUAL_TRIGGER_TOKEN>`:

- `POST /run`
- `POST /run?push=0`
- `GET /status`
- public `GET /health`

# Civitai + ComfyUI creative ecosystem monitor

Daily Cloudflare Worker monitor for:

- Civitai models, LoRAs and workflows: new releases, day/week rankings, downloads, likes and tips;
- ComfyUI Registry nodes: new nodes, install/download growth and GitHub Star growth.

The official Civitai public API does not expose a reliable favorite count or actual generation count, so the report does not fabricate those metrics. The official Comfy Registry currently errors when sorting by downloads; the Worker therefore checks new nodes and the Star leaderboard every day and rolls through 24 of roughly 54 registry pages per day.

Secrets: `FEISHU_WEBHOOK_URL`, `MANUAL_TRIGGER_TOKEN`.

Schedule: 06:35 Asia/Shanghai (`35 22 * * *` UTC).

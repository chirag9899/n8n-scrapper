# twitterapi.io Webhook Backend

Minimal Express service that receives twitterapi.io `tweet_filter` webhooks, responds instantly with `200 OK`, and optionally forwards the payload to n8n (or any downstream processor). Designed for Render, Railway, Fly.io, or any Node host.

## Features

- `/webhook` POST endpoint with JSON parsing
- Optional `X-API-Key` verification (`WEBHOOK_SECRET`)
- Async forwarder to `N8N_WEBHOOK_URL`
- `/health` endpoint for uptime checks
- `/events` endpoint shows last 100 stored payloads (writes to `data/events.log`)
- Ready-to-deploy folder with `.env` template

## Quick Start (local)

```bash
cd webhook-backend
cp .env.example .env      # fill in secrets + URLs
npm install
npm run dev               # node --watch src/server.js
```

Send a sample payload:

```bash
curl -X POST http://localhost:8080/webhook \
  -H "Content-Type: application/json" \
  -H "X-API-Key: super-secret" \
  -d '{"rule_id":"test","tag":"demo","payload":[{"tweet_id":"1"}]}'
```

View stored events (last 100):

```bash
curl http://localhost:8080/events | jq
```

## Environment Variables

| Name | Required | Description |
| --- | --- | --- |
| `PORT` | No | Port for the HTTP server (`8080` default). |
| `WEBHOOK_SECRET` | Recommended | Expected `X-API-Key` header value. Empty value disables auth. |
| `N8N_WEBHOOK_URL` | Optional | If set, each payload is POSTed to this URL. |
| `FORWARD_TIMEOUT_MS` | No | Milliseconds to wait for the forward request (`1500` default). |

## Deploying to Render / Railway

1. Push `webhook-backend/` to your repo.
2. Create a **Web Service** pointing to that folder.
3. Build command: `npm install`
4. Start command: `npm start`
5. Set env vars (`WEBHOOK_SECRET`, `N8N_WEBHOOK_URL`, optional `PORT`, `FORWARD_TIMEOUT_MS`).
6. Note your public URL, e.g. `https://your-app.onrender.com/webhook`.

## Hooking up twitterapi.io

1. In the dashboard → **Tweet Filter Rules** → **Webhook Configuration**, paste your deployed `/webhook` URL.
2. `update_rule` (or dashboard toggle) to set `running: true`, `callback_url: <your-webhook>`.
3. Watch the backend logs: each POST logs `rule_id`, `tag`, and tweet count.
4. Confirm data reaches n8n (or whatever you configured in `N8N_WEBHOOK_URL`).

## Production Tips

- Keep `/webhook` extremely fast (<2 s). Push heavy work to n8n/workers.
- Always return `200` even if downstream forwarding fails (log it instead).
- Rotate `WEBHOOK_SECRET` periodically; update both this service and twitterapi.io.
- Consider persisting payloads (DB/queue) if you need guaranteed delivery.

## License

MIT



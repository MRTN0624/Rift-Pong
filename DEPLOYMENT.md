**English** | [Español](DESPLIEGUE.md)

# Vercel deployment (phase 10.1)

Webpack builds the frontend into `dist`. The `api/rift.mjs` Node.js function serves REST and WebSocket on the same public origin. Upstash Redis provides shared temporary state; no developer computer or separately managed server needs to remain powered on.

Public application: [https://rift-pong.vercel.app/](https://rift-pong.vercel.app/)

## Configuration

1. Import the GitHub repository into Vercel using the repository root and the **Other** framework preset. Use Node.js 24.x.
2. Provision Upstash for Redis in Frankfurt (`fra1`), connect it to Production and retain its credentials as sensitive environment variables. The function uses `KV_URL` or `REDIS_URL` (Redis TCP/TLS URL), not REST variables. Never copy credential values into the repository, frontend or documentation.
3. `vercel.json` specifies `npm ci`, `npm run build`, `dist`, Fluid compute, Frankfurt and a 300-second maximum duration. WebSockets proactively close at 270 seconds to use existing session recovery.
4. Do not set `RIFT_API_ORIGIN`: the frontend uses its own origin for API and WSS. If a custom domain is not recognized automatically, set `RIFT_ALLOWED_ORIGINS` to the exact HTTPS origin without a trailing slash. Do not use wildcards.
5. Push changes to GitHub and wait for Vercel deployment. New environment variables take effect on a new deployment.

## Verification

- Open `/api/health` on the public domain; expect HTTP 200 and `{"status":"ok","service":"rift-pong"}`. Redis connection failures return 503.
- Open two tabs; create a room, join, chat, start, pause, resume and finish a match. Verify rematch and host departure.
- Reload one tab and verify session recovery. Keep both tabs connected for over five minutes to check periodic closure and reconnection.
- Test an independent room, then two computers on independent networks. Verify HTTPS/WSS and absence of dependencies on the local server.
- Monitor Vercel usage and Upstash commands. The free plan has quotas; ten rooms is an initial application cap, not guaranteed capacity or unlimited usage. Synchronization command usage grows with match duration and room count. Keep automatic plan upgrades disabled if avoiding tariff changes.

## Testing

`npm test` includes six multi-instance cases using a shared test store. The optional real Redis test requires an independent test Redis service; do not point it at production. With a test URL configured locally in `RIFT_TEST_REDIS_URL`, run `npm run test:distributed`. Never publish the variable value. Simulation targets 60 steps/s; Vercel broadcasts batched steps at up to approximately 30 snapshots/s. Actual latency and quotas must be measured in production.

The public deployment is operational following an initial functional check. The automated real Redis test in a separate testing environment and extended cross-network validation remain pending.

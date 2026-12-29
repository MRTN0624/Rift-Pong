**English** | [Español](SEGURIDAD.md)

# Rift Pong · Phase 9.3 — Security

## Scope

Desktop web application without accounts, with two-player invitation-based rooms. The six-character code is a shareable identifier, not an authentication credential. Anyone who knows the code can retrieve public room information (status and display names) and request the available slot. Do not use personal information as display names.

### Existing controls retained

- Random 256-bit session credentials, stored as SHA-256 hashes in server memory and compared using `timingSafeEqual`. The client stores its credential in `sessionStorage` for session recovery; the credential is not included in links or URLs.
- WebSocket binding to a session and slot; match and chat actions check membership and the current connection. Only the host starts a match. Explicit host departure invalidates the room and credentials; the guest does not inherit the host slot.
- Physics, scores, winners and paddle speed are server-authoritative. The browser sends movement direction, identifiers and, when needed, the pause revision; client scores are not trusted.
- Validated display names, text-only chat rendering (`textContent`) and temporary per-room history: up to 50 messages and five sends per player per ten seconds. History is cleared if the guest changes or the room closes.
- Heartbeat, session-binding deadline, reservation and room expiration, reconnection and removal of replaced connections. Two players maximum per room.

### Phase 9.3 changes

1. **REST API:** 4 KiB JSON body limit, compressed JSON bodies rejected, permitted methods, restrictive headers, no response caching and no internal exception details. Node header and request reception timeouts are 10 and 15 seconds (not response processing limits); maximum HTTP headers size is 8 KiB. Client API requests do not follow redirects or send cookies.
2. **Origins:** exact allowed-origin list for REST/CORS and WebSocket. Production requires configured HTTPS origins without wildcards and an authorized Origin on WebSocket upgrades. Non-browser REST clients may omit Origin but remain subject to limits and private-action authentication. CORS is not authorization.
3. **WebSocket:** accepts only `/rift-ws` without query parameters. JSON shape and exact fields are checked before dispatch. Binary frames, unsupported types and unexpected structures are rejected. Match/chat errors stay in their respective channels. Application messages are limited to 4 KiB; compression is disabled and fragmentation is bounded. Connections that exceed the message budget or repeatedly send malformed messages are closed. Ping/pong and outgoing buffers are limited. Errors do not reflect untrusted data.
4. **Abuse controls:** token-bucket budgets, bounded memory, inactive-entry cleanup, global and per-IP socket limits, and request and upgrade limits. X-Forwarded-For is not trusted unless supplied by an explicitly configured trusted proxy.
5. **Frontend:** production CSP permits same-origin scripts without inline scripts or eval; inline styles are needed for Canvas and HTML. The backend origin is set at build time. Static Vercel security headers are configured. User chat text is not converted to HTML or automatically linked.
6. **Dependencies:** `html-webpack-plugin` was replaced with a small Webpack API plugin because only static HTML and bundle injection were needed. A clean subsequent installation returned zero vulnerabilities in `npm audit`, including development dependencies. This is a point-in-time result, not a promise against future advisories.

## Initial limits

Budgets allow bursts and refill continuously. Development values accommodate local concurrency tests in which clients share an IP. Production limits need adjustment using metrics and real users; multiple people may share a public IP.

| Control | Development/tests | Production |
|---|---:|---:|
| API requests per IP | 1000/min | 180/min |
| Room creation per IP | 120/min | 20/min |
| Global API requests | 5000/s | 1200/s |
| Upgrade attempts per IP | 500/min | 60/min |
| Global upgrade attempts | 600/s | 120/s |
| Concurrent sockets | 512 | 512 |
| Concurrent sockets per IP | 256 | 64 |
| Messages/ping-pong frames, unbound | 20/s | 20/s |
| Messages/ping-pong frames, bound | 240/s | 240/s |

Normal match input is around 20 client inputs per second plus direction changes. Snapshot frequency is unchanged. Per-IP quotas mitigate basic abuse rather than providing comprehensive distributed-denial-of-service protection.

## Development

From the repository root in PowerShell:

```powershell
npm ci
npm audit
npm run test:security
npm test
npm run build
npm run server
```

In another terminal:

```powershell
npm run dev
```

Webpack proxies port 3000 to backend port 3001. HTTP origins on port 3000 for localhost, loopback and private IPv4 LAN addresses are permitted automatically during development. For another development address, configure its exact origin in `RIFT_ALLOWED_ORIGINS`. Do not expose development mode as a public service.

## Production preparation (phase 10)

Both frontend and backend are planned for Vercel. The present HTTP/WebSocket server maintains state in process memory and runs simulation through a timer. Adapting the server lifecycle, shared state across instances and connection recovery to Vercel is pending. The following examples describe the current Node server configuration; they use fictitious domains and are not verified Vercel endpoints or deployment configuration.

Backend variables:

```powershell
$env:NODE_ENV = "production"
$env:RIFT_ALLOWED_ORIGINS = "https://rift-pong.example"
npm run server
```

Use the actual HTTPS origin with no trailing slash; separate exact origins with commas if required, never a wildcard. Production startup requires origin configuration.

Proxy configuration is optional but necessary for real-IP accounting if all connections arrive through a proxy. Set `RIFT_TRUST_PROXY` only to verified proxy IP addresses/CIDRs. Do not trust direct-client headers or blanket network ranges without verifying infrastructure. The target behind the proxy must be protected from direct access.

Frontend build variable if frontend and backend use different origins:

```powershell
$env:RIFT_API_ORIGIN = "https://api.rift-pong.example"
npm run build
```

API and WebSocket URLs are derived as /api and wss://…/rift-ws. The bundle contains no secrets. A shared origin does not require the variable. `vercel.json` contains static headers, not the deployed backend infrastructure.

**Pending:** Vercel adaptation and production verification of HTTPS/WSS, certificates, TLS termination, direct-backend access restrictions where applicable, origins, real IP, limits, CSP and connections across different networks. The development Node server uses HTTP; TLS must be handled by the public infrastructure. Local configuration is not production security validation.

## Test evidence

- `npm run test:security`: 10 security tests (origins, preflight, limits, malformed JSON, frames, capacity, impersonation and credentials).
- `npm test`: 125 passing tests.
- `npm run build`: successful build.
- `npm audit`: zero vulnerability reports after a clean installation.
- Local load with 50 rooms and 100 clients: all six concurrency tests passed.
- Local Chromium with production bundle and CSP: room creation, WebSocket connection, literal chat rendering and match start.

These are not an external audit or certification. Accounts, global moderation, multi-instance high availability, persistent storage and infrastructure-level DDoS protection are outside the currently verified scope. The initial README will be updated with deployment evidence during phases 10 and 11.

## References

- [OWASP WebSocket Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)
- [Express production security best practices](https://expressjs.com/en/advanced/best-practice-security.html)
- [Express proxy and client identity guidance](https://expressjs.com/en/guide/behind-proxies.html)
- [ws API documentation](https://github.com/websockets/ws/blob/master/doc/ws.md)

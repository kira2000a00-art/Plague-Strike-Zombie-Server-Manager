# Backend integration boundary

## Existing Backend repository

The current Backend is maintained separately in `kira2000a00-art/Plague-Strike-Server`.

Its existing community directory implementation includes:

- normalized public server records in `src/contracts.ts`;
- directory filtering and sorting in `src/directory.ts`;
- read-only HTTP routes `GET /v1/servers` and `GET /v1/servers/status` in `src/http-handler.ts`;
- refresh orchestration and snapshot storage described in the Backend README.

The public directory API is a browser/discovery data source. It is **not** an authenticated owner control API.

## Important separation

The Backend architecture explicitly separates:

1. **Official Dedicated Server fleet** — matchmaking allocations and official match lifecycle.
2. **Community Server Directory** — public discovery of community-operated servers.
3. **Server Manager control plane** — owner authentication, server ownership, VPS Agent pairing, status/telemetry and authorized administrative commands.

The third area is the responsibility of this Server Manager project and requires new, reviewed contracts. It must not be inferred from the public directory routes.

## Current integration status

| Capability | Existing evidence | Server Manager status |
|---|---|---|
| Public community server listing | `GET /v1/servers` | Not connected |
| Directory status | `GET /v1/servers/status` | Not connected |
| Owner sign-in / session | Backend has account/session modules | No owner-role contract confirmed |
| Community server ownership binding | Not confirmed in inspected directory contract | Not implemented |
| VPS Agent enrollment / pairing | Not confirmed as an implemented community-manager flow | Not implemented |
| Agent heartbeat and telemetry for community servers | Not confirmed in inspected directory API | Not implemented |
| Start / stop / restart / update commands for community servers | Not confirmed | Not implemented |
| Admins, bans and live console for community servers | Not confirmed | Not implemented |

## Integration rules

- Do not reuse official matchmaking server credentials as community owner credentials.
- Do not expose internal orchestrator HMAC routes to browsers.
- Do not treat a public directory record or Steam server-list record as proof of server ownership.
- Do not send privileged commands directly from the browser to a VPS.
- Do not display simulated online status, player counts, CPU, memory or command success.
- The Backend must authenticate the owner, authorize access to the exact server, record an audit event and relay a narrowly scoped command to an authenticated Agent.
- Agent enrollment must use a short-lived, single-use pairing flow; the exact protocol must be designed and reviewed before implementation.
- Any new Backend endpoints or database changes belong in the Backend repository, with its own architecture update, migrations and tests. They are not to be silently duplicated here.

## Next implementation gate

Before connecting the UI to live data, inspect the Backend's current HTTP router and session contracts, then propose a dedicated community-owner/Agent control-plane contract. The contract must specify identity, ownership, roles, pairing, heartbeat, command allowlist, acknowledgements, audit events, replay protection, timeouts and revocation.

No production integration is claimed by this document.

## Owner session integration prerequisites

The Backend session foundation uses an opaque session credential. Browser login is expected to receive the `__Host-psz_session` cookie with `Secure`, `HttpOnly`, `Path=/` and `SameSite=Lax`; frontend JavaScript must never read or persist this credential. The Backend session authenticator also supports Bearer transport for native clients, but the browser Manager must not invent or extract a Bearer token from an HttpOnly cookie.

The owner-list API client sends browser credentials using Fetch `credentials: "include"` by default. This requires the deployed Backend application router to be configured with the exact Manager HTTPS origin in its allowlist; the router's credentialed CORS response must remain origin-specific (never `*`). Cookie SameSite policy still applies, so deployment origins must be compatible with the configured cookie policy.

The Backend router exposes `GET /v1/session/csrf` for cookie-session clients. It is needed before cookie-authenticated state-changing requests, which must send the returned token in `x-psz-csrf`. The owner-list `GET /v1/community-servers/owned` is read-only; the community handler rejects cross-site cookie requests. The Manager must not treat a successful CORS preflight as authentication.

The community routes are optional dependencies of the Backend application router. A source-level route definition does not prove that a deployed service has mounted the community handler or configured its PostgreSQL store, session authenticator, CSRF verifier, trusted client metadata and rate limiter.

### Current Manager gate

The Manager frontend currently has no login flow, session-state provider, Backend-origin configuration or sign-out flow. The API client is intentionally not called by the UI until those pieces are implemented and the deployed Backend route is confirmed. No live owner authentication or server listing is claimed.

## Browser sign-in: unresolved provider-proof boundary

Do not add a Steam sign-in button that calls `POST /v1/auth/steam` from the browser without a provider-proof implementation. The current Backend Steam handler accepts a `platformProof` string and passes it to the Steam verifier; the verifier contract is for a Steam Web API authentication ticket. The browser Manager has no Steamworks runtime and cannot mint that game-client ticket by itself.

The Backend Steam handler does support browser cookie delivery after a valid proof is submitted: when an allowlisted `Origin` is present, it sets the `__Host-psz_session` HttpOnly cookie and omits the raw session token from JSON. This is only the session-issuance transport; it does not implement the browser's Steam identity proof acquisition or callback.

A browser-oriented Steam OpenID 2.0 flow is a distinct protocol and must be implemented and verified server-side. It must validate the OpenID response with Steam, derive the SteamID only from the verified provider response, then resolve/create the canonical PSZ account and issue the same HttpOnly session cookie. It must not accept a client-supplied SteamID, trust a redirect parameter without provider verification, or repurpose the Steam Web API ticket endpoint with OpenID fields.

### Gate before implementing the Manager login UI

1. Implement or identify a dedicated Backend browser-login route using Steam OpenID 2.0 (or another explicitly approved browser-capable identity provider).
2. Add Backend tests for signature/return_to/realm validation, replay protection, exact Origin policy, account resolution and HttpOnly cookie issuance.
3. Confirm the deployed Backend mounts that route and has the required Steam configuration and rate limiting.
4. Only then add the Manager sign-in, session check, sign-out and owner-server list flow.

Current repository evidence: Manager has no login/session modules, no Backend-origin environment configuration and no dependency lockfile. Its package build script is `tsc --noEmit && vite build`, but no build was executed in this review. Therefore this change intentionally does not add a non-functional login UI or fabricate a browser authentication proof.

# Backend integration boundary

## Repositories and current implementation branches

- Backend: `kira2000a00-art/Plague-Strike-Server`
- Server Manager: `kira2000a00-art/Plague-Strike-Zombie-Server-Manager`

The Manager must use the Backend as the authority for identity, ownership, Agent credentials, server lifecycle and telemetry. It must not infer ownership from public server listings or accept owner IDs supplied by the browser.

## Owner authentication

The Manager browser flow is implemented in this repository's PR #4:

- Steam sign-in starts with a top-level navigation to `GET /v1/auth/steam/openid/start`.
- The Backend verifies Steam OpenID and issues the existing `__Host-psz_session` Secure, HttpOnly cookie.
- Manager confirms the cookie-backed session through `GET /v1/session/csrf`.
- Sign-out uses `POST /v1/session/revoke` and the in-memory CSRF token.

Backend Steam OpenID source implementation is in [Backend PR #146](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/146). It is still an open draft PR; it is not evidence that the deployed Backend supports the flow.

## Owner community-server listing

The Manager uses the separate owner-scoped contract in `src/contracts/community-server.ts` and client in `src/api/community-servers.ts`.

Endpoint:

```http
GET /v1/community-servers/owned
Accept: application/json
Cookie: __Host-psz_session=...
```

Expected response:

```json
{
  "servers": [
    {
      "communityServerId": "UUID",
      "name": "Community server",
      "createdAt": "ISO-8601 timestamp",
      "revokedAt": null,
      "agentVersion": null,
      "serverProcessState": "unknown",
      "serverBuild": null,
      "currentMap": null,
      "currentMode": null,
      "playerCount": null,
      "lastSeenAt": null,
      "heartbeatFresh": false,
      "agentCredentialActive": false,
      "publicListing": {
        "enabled": false,
        "address": null,
        "gamePort": null,
        "queryPort": null,
        "maxPlayers": null,
        "region": "unknown",
        "passwordProtected": false,
        "tags": []
      }
    }
  ]
}
```

The example is a schema illustration, not live server data. The Manager validates the response at runtime and renders only values returned by the Backend. No mock server records or simulated telemetry are used.

The Backend owner-list handler and PostgreSQL store are part of [Backend PR #88](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/88). That PR is still an open draft. The Manager integration in PR #4 is therefore source-level work awaiting the Backend implementation to be integrated and deployed.

## Browser security and deployment

- Set `VITE_PSZ_API_ORIGIN` to the exact public HTTPS Backend origin at Manager build time.
- Configure the Backend with the exact Manager origin in its credentialed CORS allowlist.
- Proposed origins are `https://manager.plague-strike-zombie.com` and `https://api.plague-strike-zombie.com`; they are placeholders, not verified registrations or deployments.
- These proposed sibling subdomains are same-site, which is compatible with the current `SameSite=Lax` session cookie policy.
- Session tokens must never be read by JavaScript or stored in local/session storage.
- The CSRF token is held only in React memory and is required for state-changing cookie-authenticated requests.
- The owner list is read-only. The Manager must not call privileged Agent command endpoints directly from the browser.

The Backend owner handler independently authenticates the session, resolves the account identity server-side, rate-limits the owner request and returns only that account's servers. The Manager does not send an owner/account identifier as an authorization claim.

## Scope and limitations

The current Manager work displays owner server metadata, process state, player count and heartbeat freshness when the Backend returns them. It does not yet implement:

- VPS Agent pairing/enrollment UI;
- start, stop, restart or update commands;
- live console, admin management or bans;
- CPU/memory telemetry, unless a future reviewed Backend contract exposes it.

These capabilities require their own Backend contracts, authorization checks, audit records, Agent command lifecycle and tests. Do not display simulated values or claim these controls are available.

## Verification status

- Manager UI and API client are in [Manager PR #4](https://github.com/kira2000a00-art/Plague-Strike-Zombie-Server-Manager/pull/4).
- Owner API implementation is in [Backend PR #88](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/88).
- Steam OpenID implementation is in [Backend PR #146](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/146).
- All three PRs remain separate and must be reviewed/integrated in dependency order.
- No live Steam round-trip, deployed API request, production deployment, or migration execution is claimed.

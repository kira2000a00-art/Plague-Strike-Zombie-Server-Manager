# Backend integration boundary

## Repositories and current implementation branches

- Backend: `kira2000a00-art/Plague-Strike-Server`
- Server Manager: `kira2000a00-art/Plague-Strike-Zombie-Server-Manager`

The Manager is a browser frontend. The Backend remains authoritative for identity, ownership, Agent credentials, server lifecycle, commands, audit and telemetry. The Manager must not infer ownership from public server listings or accept owner IDs supplied by the browser.

All references to open pull requests and integration branches below describe source-level work. They do not prove that the code has been merged, deployed, configured or tested against a live service.

## Owner authentication

The Manager browser flow is implemented in Manager PR #4:

- Steam sign-in starts with a top-level navigation to `GET /v1/auth/steam/openid/start`.
- The Backend verifies Steam OpenID and issues the existing `__Host-psz_session` Secure, HttpOnly cookie.
- Manager confirms the cookie-backed session through `GET /v1/session/csrf`.
- Sign-out uses `POST /v1/session/revoke` and the in-memory CSRF token.

Backend Steam OpenID source implementation is in [Backend PR #146](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/146). It remains an open Draft PR; it is not evidence that the deployed Backend supports the flow.

**Integrated Backend source:** Backend PR #154 now combines the owner-listing API (PR #147), Linux Agent enrollment/bootstrap (PR #148), and Steam OpenID (PR #146) on `integration/backend-full-with-steam-openid`. The combined head verified by Backend CI is `2387adcc5eaea34ca1b3bd9d17f4aa61c43cca0d`. This is a source-level integration on a Draft PR, not a deployed service. The Manager must use a Backend deployment built from this reviewed combined revision (or a later reviewed descendant) before live testing.

## Owner community-server listing

The Manager uses the owner-scoped contract in `src/contracts/community-server.ts` and the API client in `src/api/community-servers.ts`.

### Read owner servers

```http
GET /v1/community-servers/owned
Accept: application/json
Cookie: __Host-psz_session=...
```

The Backend resolves the owner account from the authenticated session. The browser does not send an account ID as an authorization claim.

The response contains the owner's community-server records, including process state, heartbeat freshness, Agent version, player count when known, credential-active boolean and public-listing configuration. It never returns the Agent credential.

The example schema and runtime validation live in `src/contracts/community-server.ts` and `src/api/community-servers.ts`. Null or unknown values must remain visibly unavailable; they must not be replaced with simulated status or telemetry.

### Update public listing settings

The Manager also exposes an owner-scoped listing editor. It sends:

```http
PUT /v1/community-servers/{communityServerId}/listing
Content-Type: application/json
Cookie: __Host-psz_session=...
x-psz-csrf: <Backend-issued CSRF token>
```

The request body contains only the public listing fields: `enabled`, `address`, `gamePort`, `queryPort`, `maxPlayers`, `region`, `passwordProtected` and `tags`.

The GET operation is read-only; the PUT operation is a state-changing owner action and requires the Backend's cookie-session Origin and CSRF protections. The Backend must resolve ownership from the session and scope the update to that owner. A successful browser response is not proof that the server is publicly reachable or that a game-server query succeeds.

The owner-list handler, PostgreSQL query, listing update route and migration 065 are implemented separately in [Backend PR #147](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/147). PR #147 remains an open Draft based on `integration/backend-pr95-plus-directory-containment`. Its CI validation applies only to its exact recorded head SHA; it does not establish deployment or migration execution.

## VPS Agent pairing and enrollment

The Manager pairing UI is implemented in Manager PR #5 in `src/components/CommunityAgentPairing.tsx` and `src/api/community-agent-pairing.ts`.

The authenticated owner submits a server label. The Manager sends:

```http
POST /v1/community-agent/pairing-challenges
Content-Type: application/json
Cookie: __Host-psz_session=...
x-psz-csrf: <Backend-issued CSRF token>

{ "serverLabel": "EU Community #1" }
```

The Backend validates the owner session, Origin and CSRF token, validates the label, applies account/client rate limits, creates a short-lived one-time pairing code and returns:

```json
{
  "challengeId": "UUID",
  "pairingCode": "pszp_...",
  "expiresAt": "ISO-8601 timestamp"
}
```

The pairing code is a temporary enrollment secret. It is shown only in the authenticated Manager flow, held in component memory, and cleared from the UI at expiry or when the pairing component is unmounted. Do not persist it in localStorage/sessionStorage, logs, analytics, URLs or source control. Clipboard copying is user initiated; the clipboard may retain a copied code after the UI expires, but the Backend must reject expired or already-used codes.

The Linux Agent redeems the code directly with the Backend using `POST /v1/community-agent/enroll`. The Manager must never receive the long-lived `psza_` Agent credential. The enrollment request uses protocol version string `"1"` and the one-time `pszp_` pairing code; the Backend returns the community server ID, credential ID, long-lived Agent credential and numeric protocol version to the Agent.

The pairing-challenge and enrollment handlers exist in the Backend integration source, including `src/community-agent-http-handler.ts`. The API application routes `/v1/community-agent/*` through an optional injected handler. A handler in source is not proof that a deployed service has mounted it, configured its PostgreSQL store/session/CSRF/rate-limit dependencies, or exposed it publicly.

Backend enrollment/bootstrap implementation is tracked in [Backend PR #148](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/148), still Draft. The Manager pairing UI is in [Manager PR #5](https://github.com/kira2000a00-art/Plague-Strike-Zombie-Server-Manager/pull/5), also Draft.

## Browser security and deployment

- Set `VITE_PSZ_API_ORIGIN` to the exact public HTTPS Backend origin at Manager build time.
- Configure the Backend with the exact Manager origin in its credentialed CORS allowlist.
- Proposed origins are `https://manager.plague-strike-zombie.com` and `https://api.plague-strike-zombie.com`; they are placeholders, not verified registrations or deployments.
- These proposed sibling subdomains are same-site, which is compatible with the current `SameSite=Lax` session cookie policy.
- Session tokens must never be read by JavaScript or stored in local/session storage.
- The CSRF token is held only in React memory and sent in the `x-psz-csrf` header for cookie-authenticated state-changing requests.
- Browser code must never connect directly to a VPS Agent or expose an Agent management port.
- The Manager must not call privileged Agent command endpoints directly from the browser.
- Never return or render the long-lived Agent credential in a Manager API response.

The Backend owner handlers independently authenticate the session, resolve the account identity server-side, rate-limit owner requests and enforce owner-scoped database access. The Manager does not send an owner/account identifier as an authorization claim.

## Scope and limitations

The current Manager source includes:
- Steam browser sign-in, session confirmation and sign-out UI;
- owner community-server listing;
- owner editing of public listing settings;
- creation and display of one-time VPS Agent pairing codes.

The Manager does not implement:
- VPS Agent runtime or installation management;
- start, stop, restart or update commands;
- live console, logs, admin management or bans;
- verified CPU/memory telemetry.

These capabilities require separate Backend contracts, authorization checks, audit records, Agent command lifecycle and tests. Do not display simulated values or claim these controls are available.

## Verification status

- Manager authentication, owner-list UI and listing editor are in [Manager PR #4](https://github.com/kira2000a00-art/Plague-Strike-Zombie-Server-Manager/pull/4).
- Manager pairing UI is in [Manager PR #5](https://github.com/kira2000a00-art/Plague-Strike-Zombie-Server-Manager/pull/5).
- Backend owner listing, Steam OpenID and Agent enrollment are combined in [Backend PR #154](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/154), head `2387adcc5eaea34ca1b3bd9d17f4aa61c43cca0d`.
- Backend CI for that exact combined SHA passed: [Server Directory CI run #4311](https://github.com/kira2000a00-art/Plague-Strike-Server/actions/runs/51874278219), including TypeScript, production build, tests, PostgreSQL 19 backup/restore and Linux Agent checks.
- Manager PR #5 build passed at its exact head `22b7bd94b1ad31a0db1c8b5f29086270d662e0c9`: [Manager CI run #51873648600](https://github.com/kira2000a00-art/Plague-Strike-Zombie-Server-Manager/actions/runs/51873648600).
- Both PRs remain Draft. These checks establish source build/test results only; no live Steam round-trip, deployed API request, production deployment, real VPS enrollment or production migration execution is claimed.
- No live Steam round-trip, deployed API request, production deployment, real VPS enrollment, or production migration execution is claimed.


## Installation v2 — Manager compatibility audit (2026-12-26)

### Current v1 UI contract observed in source

The current integration branch uses these exact v1 operations:
- Steam owner session: `GET /v1/auth/steam/openid/start`, `GET /v1/session/csrf`, `POST /v1/session/revoke`.
- Owner server list: `GET /v1/community-servers/owned`, returning a flat `{ servers: PSCommunityServer[] }`.
- Public listing update: `PUT /v1/community-servers/{communityServerId}/listing`.
- Pairing challenge: `POST /v1/community-agent/pairing-challenges` with `{ serverLabel }`, returning `{ challengeId, pairingCode, expiresAt }`.
- The Agent, not the Manager, redeems the pairing code at `POST /v1/community-agent/enroll`.

The current Manager source does not implement Agent enrollment, installation lifecycle, child creation, server lifecycle commands, console, logs, bans or verified host telemetry. Its pairing UI only creates/displays the temporary challenge.

### v2 domain change

The target model is `Owner → Agent Installation → Community Server Instances`, not `Owner → one pairing code → one Community Server`.

The Manager must therefore add separate owner-facing operations for:
1. Listing/creating/selecting Installations.
2. Creating an Installation-scoped enrollment challenge.
3. Viewing Installation enrollment/credential status without receiving credential material.
4. Listing and creating child Community Server instances under the selected Installation.
5. Revoking/rotating Installation credentials with explicit confirmation and clear impact disclosure.
6. Managing each child independently (public listing, status, heartbeat, and later commands).

Enrollment challenge consumption must not create a child Community Server. Child provisioning is a separate owner-authorized Backend operation. Installation-level actions and child-level actions must be visually and semantically distinct.

### Compatibility and rollout

- Keep v1 Manager clients and screens isolated while v1 Agent installations remain supported.
- Add separate v2 TypeScript contracts, runtime validators and API clients only after the Backend route schemas and error model are frozen.
- Never reinterpret `serverLabel` as `installationLabel` on the existing v1 route.
- Never send Agent credentials, private keys, enrollment proof, idempotency secrets or credential digests to the browser.
- Do not store pairing codes or enrollment secrets in browser storage, URLs, analytics or logs.
- All state-changing owner calls use the HttpOnly cookie session, exact configured Backend origin, Origin policy and in-memory CSRF header.
- Owner identity is derived from the Backend session, never a browser-supplied owner/account ID.
- Do not retry a state-changing request after an ambiguous result unless the v2 contract defines its idempotency behavior.
- Do not claim an Installation or child server was created until the Backend returns and the Manager validates the durable resource identity.

### UI data model

The v2 UI should represent:
- Installation summary: opaque installation ID, owner-visible label, enrollment state, credential status, last Agent contact, Agent version and child count.
- Child instance: opaque communityServer ID, display name, provision state, process state, heartbeat freshness, game metadata, public listing and child-specific lifecycle status.

Installation credential state is not a server process state. A connected Agent does not imply that every child server is running. A running child does not prove that the Agent credential remains valid for future operations. Keep these states separate.

The Manager must not expose or accept local systemd unit names, executable paths, filesystem paths, sudoers fragments or host privilege settings. Those are controlled by the Linux Agent installer and Backend authorization contract.

This is a source-level compatibility audit. It does not authorize or imply a live v2 implementation, Backend migration, deployment or production configuration change.

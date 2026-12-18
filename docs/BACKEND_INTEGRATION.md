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

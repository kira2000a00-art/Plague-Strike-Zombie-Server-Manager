# Backend integration boundary

## Repositories

The Server Manager UI is maintained in this repository. The Backend is maintained separately in `kira2000a00-art/Plague-Strike-Server`.

Backend changes (HTTP routes, authorization, persistence, migrations and Agent lifecycle) belong in the Backend repository. This repository owns the browser UI and its integration contract; it must not duplicate Backend business logic.

## Strict separation

The Backend has three distinct areas:

1. **Official Dedicated Server fleet** — matchmaking allocation, admission and official match lifecycle.
2. **Community Agent control plane** — owner pairing, Agent identity, heartbeat and command delivery for owner-operated VPS servers.
3. **Community Server Directory** — public, read-only discovery of community servers.

The Manager must use the Community Agent control plane for owner operations. A public directory record is not proof of ownership and must never authorize management. Official matchmaking server credentials and internal orchestrator HMAC routes must never be exposed to the browser or reused as community-owner credentials.

## Verified Backend state (repository inspection: 2026-12-19)

| Capability | Backend evidence | Actual integration state |
|---|---|---|
| Public directory contracts and filtering | `src/contracts.ts`, `src/directory.ts` | Implemented as reusable code |
| Legacy public directory handler | `src/http-handler.ts`, routes `GET /v1/servers` and `GET /v1/servers/status` | Handler exists, but is not wired into `createPostgresApiRuntime` / `src/server.ts`; do not assume these routes are served by the current API process |
| New normalized directory read route | Backend PR #88, `GET /v1/community-servers` | Draft only; injectable handler, no production provider/runtime composition yet |
| Owner pairing challenge | `POST /v1/community-agent/pairing-challenges` | Implemented in the Backend handler/runtime; uses the authenticated account session and CSRF validation for cookie sessions |
| Agent enrollment | `POST /v1/community-agent/enroll` | Implemented in the Backend handler/runtime; single-use pairing challenge creates a community server identity and Agent credential |
| Agent heartbeat | `POST /v1/community-agent/heartbeat` | Implemented with credential authentication, process-generation fencing and sequence validation |
| Agent command polling / acknowledgement / result | `POST /v1/community-agent/commands/poll`, `.../{commandId}/ack`, `.../{commandId}/result` | Agent-side lifecycle endpoints exist |
| Owner server listing / details / command creation | No complete owner-facing route confirmed in the inspected HTTP handler | Not implemented/verified |
| Public listing metadata from Community Agent | Current heartbeat does not report public address, game/query ports, capacity, region, visibility or tags | Not implemented |
| PostgreSQL-backed public directory provider and runtime composition | Not present in the inspected API runtime | Not implemented |
| Browser UI integration | `src/App.tsx` | Not connected; frontend shell only |
| Community Agent executable | No Agent binary/source in this repository | Not implemented |

Backend PR #88: https://github.com/kira2000a00-art/Plague-Strike-Server/pull/88

The PR is a draft and must not be treated as a deployed API. Its current directory contract still uses a SteamID-shaped identifier; the Community Agent uses UUID server identities. These identifiers must be reconciled before a Community-Agent-backed public directory is implemented. Never fabricate a SteamID from a community server UUID.

## Trust and integration rules

- The browser is untrusted. It must never connect directly to a VPS Agent with privileged credentials.
- The Backend is authoritative for account identity, server ownership, role checks, pairing, command authorization, audit records and revocation.
- A successful browser request is not proof that a VPS command completed. Display the Backend/Agent acknowledgement and terminal execution result separately.
- Do not infer owner authorization from a public directory record, a Steam server-list record, a server UUID supplied by the browser, or UI visibility.
- Do not display simulated online status, player counts, CPU, memory or command success. Missing values must remain explicitly unavailable.
- The Backend must authorize every owner operation against the exact community server and persist an audit event.
- Agent credentials and pairing codes must never reach browser storage, browser logs, analytics or frontend source.
- The Agent must use authenticated outbound TLS, a fixed operation allowlist and replay-resistant command handling. Do not accept arbitrary shell commands from the UI.
- Do not expose internal official-server orchestration routes to the Manager.

## Integration gates

Before connecting live server data or controls, complete and review these Backend contracts:

1. A stable neutral community `serverId` and public-listing metadata schema (address, game port, optional query port, capacity, region, password flag, tags and explicit visibility).
2. Heartbeat validation and persistence for those fields; public listing must include only explicitly listed, healthy and sufficiently fresh servers.
3. A production-safe PostgreSQL directory provider/snapshot strategy and composition in the running API runtime. A process-local file snapshot is not a multi-instance production store.
4. Owner-facing server list/details and typed command-creation routes, with per-server authorization, role policy, rate limits, idempotency and audit.
5. Explicit status/timeout semantics for Agent heartbeat, command delivery, acknowledgement, result and revocation.
6. Integration tests covering ownership isolation, unlisted/stale/offline filtering, invalid metadata, duplicate/replayed commands and fail-closed behavior.
7. A separately reviewed Agent release, packaging, secure credential storage, update integrity and rollback strategy.

Only after these gates pass should the Manager connect live controls. Until then, the UI must remain read-only/mock-free and clearly show unavailable or not-yet-connected states.

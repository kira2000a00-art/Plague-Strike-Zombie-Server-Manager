# Community VPS Agent Protocol v1 — RFC

Status: v1 protocol contract under active implementation. Backend implementation is partial and not release-ready; the Agent binary is not implemented. This RFC applies only to owner-operated Community Dedicated Servers, never to the official matchmaking fleet.

## 1. Transport decision

Version 1 uses outbound HTTPS long polling.

- Agent initiates every connection to the configured Backend HTTPS origin.
- TLS certificate and hostname validation are mandatory. No insecure fallback.
- No inbound management port is opened on the VPS.
- The Agent maintains at most one outstanding command-poll request per registered server identity.
- Long-poll maximum wait: 25 seconds. The Agent reconnects with bounded exponential backoff and jitter after network errors.
- Backend responses are bounded in size. Agent applies connect, response and total-operation timeouts.
- HTTP/2 may be used when available, but HTTP/1.1 compatibility is retained.
- WebSocket, MQTT and browser-to-Agent connections are out of scope for v1.

The 25-second poll wait and 30-second delivery lease are initial protocol defaults, not measured performance limits. They can be adjusted after load testing.

## 2. Base URL and versioning

The production origin is supplied by the signed/verified Agent installation configuration and must use HTTPS. No production hostname is fixed in this RFC.

Agent routes are prefixed with /v1/community-agent. Owner control routes use /v1/community-servers/{communityServerId}.

Content type: application/json; charset=utf-8.

Unknown major protocol versions are rejected. Additive optional fields may be introduced within v1; changing field meaning or required fields requires a new protocol version.

## 3. Enrollment

### Owner workflow

1. Owner signs in to the Manager and requests a pairing challenge for a new community server.
2. Backend returns a short-lived challenge and displays it once.
3. Owner runs the Agent setup command on the VPS and provides the challenge through a hidden prompt or protected stdin, never as a command-line argument.
4. Agent redeems the challenge over TLS.
5. Backend atomically consumes the challenge and issues an Agent credential bound to one immutable communityServerId.
6. Agent stores the credential with restrictive OS permissions and begins heartbeat/polling.

### POST /v1/community-agent/pairing-challenges

Owner-authenticated Manager request. Cookie sessions require Origin and CSRF validation.

Request:
- serverLabel: trimmed display name, 1–80 characters

Success response:
- challengeId
- pairingCode: one-time secret, shown once
- expiresAt: Backend timestamp

### POST /v1/community-agent/enroll

Unauthenticated except for the one-time pairing challenge.

Request:
- protocolVersion: "1"
- pairingCode: one-time secret

Success response:
- communityServerId: opaque server identifier
- agentCredential: high-entropy bearer secret, returned once
- credentialId: opaque credential identifier
- protocolVersion: 1 (JSON number)
- heartbeatIntervalSeconds: positive integer; current Backend value is 15 seconds

Security:
- Pairing code is generated using a cryptographically secure random generator, shown once, short-lived, single-use and rate-limited.
- Store only a keyed digest or strong hash of the pairing code.
- Consume it atomically; concurrent redemption attempts must yield at most one success.
- Never log request bodies, pairing codes or issued credentials.
- Enrollment is bound to the authenticated owner and intended server registration.
- Enrollment response must use TLS and no redirects to a different origin.
- Agent credential is scoped to one communityServerId and Agent API only; it cannot authenticate a user or access other servers.

Exact challenge entropy, lifetime and credential rotation cadence must be set in the Backend security configuration before release.

## 4. Agent authentication

After enrollment, every Agent request includes:

Authorization: Bearer <agentCredential>

The credential must be stored outside the repository and outside ordinary logs. The Backend resolves communityServerId from the credential record; it must ignore any client-supplied owner ID or identity override.

Credential revocation takes effect server-side and immediately disables public listing. A 401 response means credential invalid/revoked and the Agent stops polling; it must not repeatedly retry with the same credential. A 403 means authenticated identity lacks permission for the requested protocol operation and is treated as a terminal configuration error until corrected.

Owner credential management is performed through the authenticated Manager Backend, never directly against the Agent:
- `POST /v1/community-servers/{communityServerId}/agent-credential/revoke` with `{ confirm: true }`.
- `POST /v1/community-servers/{communityServerId}/agent-credential/rotate` with `{ confirm: true }`; the replacement bearer secret is returned once.

Both operations require owner authorization. Cookie sessions require Origin and CSRF validation.

## 5. Heartbeat

### POST /v1/community-agent/heartbeat

Request:
- protocolVersion: 1 (JSON number)
- agentVersion
- processGeneration: new random UUID each Agent process start
- sequence: monotonically increasing unsigned integer within that generation
- serverProcessState: stopped | starting | running | stopping | failed | unknown
- serverBuild: optional bounded version string
- currentMap: optional bounded string, only from a trusted game-server adapter
- currentMode: optional bounded string, only from a trusted game-server adapter
- playerCount: optional integer with validated bounds, only from a trusted game-server adapter
- telemetry: optional CPU/memory/disk measurements, only when enabled
- publicListing: optional public-directory configuration object. When present, it contains:
  - enabled: boolean owner-controlled visibility switch;
  - address: public IPv4, IPv6, or DNS hostname, 1–253 characters;
  - gamePort: integer 1–65535;
  - queryPort: null or integer 1–65535;
  - maxPlayers: integer 1–512;
  - region: `europe | north_america | south_america | asia | oceania | middle_east | africa | unknown`;
  - passwordProtected: boolean;
  - tags: up to 32 unique strings, each 1–32 characters using letters, digits, dot, underscore or hyphen.

For a server to remain visible in the public directory, the Agent sends `publicListing` on every heartbeat. Omitting the object fails closed and hides the server; sending `enabled: false` explicitly disables listing while retaining the other metadata. If `playerCount` is reported, it must not exceed `publicListing.maxPlayers`. The Backend validates these fields and stores them; the Agent must not derive player count from an untrusted source.

Response:
- accepted: true
- serverTime: Backend timestamp
- nextHeartbeatSeconds: positive integer; current Backend value is 15 seconds
- commandPollAfterSeconds: non-negative integer

Backend rules:
- Set lastSeenAt using Backend/database time.
- Reject duplicate or decreasing sequence values within a processGeneration.
- Reject heartbeat from a superseded processGeneration after a newer generation is accepted.
- Validate all bounds and enum values.
- Do not trust heartbeat data as authoritative match results, player rewards or anti-cheat evidence.
- Missing heartbeat changes connectivity to stale/offline after a configured timeout; it does not delete the server.

The Agent must not submit hostnames, OS usernames, filesystem paths, SSH credentials or VPS provider credentials.

## 6. Command polling

### POST /v1/community-agent/commands/poll

Request:
- protocolVersion: 1 (JSON number)
- processGeneration: UUID for the current Agent process

The request may be held open for up to 25 seconds. Backend returns either:
- `commands: []` when no work is available; or
- one command object, initially limiting v1 to one outstanding lifecycle command per server.

A delivered command has a 30-second delivery lease. If the Backend does not receive an acknowledgement before the lease expires, the same command ID may be delivered again, including after the Agent process generation changes. The lease is a transport-recovery mechanism, not exactly-once execution. The Agent must durably deduplicate by `commandId` and return the previously stored state rather than execute a duplicate.

Command object:
- commandId: globally unique opaque identifier
- communityServerId
- operation: server.start | server.stop | server.restart | server.status.refresh
- `server.update` is reserved but disabled in v1 until signed artifact verification and rollback are implemented; Backend does not accept it from owners or dispatch it
- issuedAt: Backend timestamp
- expiresAt: Backend timestamp
- idempotencyKey
- parameters: operation-specific object, strictly schema-validated
- protocolVersion: 1 (JSON number)

Backend must never send arbitrary shell text, executable paths or scripts. The Agent must reject unknown operations and unknown required parameters.

Lifecycle commands for one server are serialized. A conflicting command is not dispatched while another lifecycle command is accepted/running.

## 7. Owner server list

### GET /v1/community-servers/owned

Owner-authenticated Manager request. Cookie sessions require Origin and CSRF validation. The route accepts no query parameters and returns at most 100 servers ordered by creation time.

Each server record includes:
- communityServerId and display name;
- createdAt and revokedAt;
- Agent version and Dedicated Server process state;
- server build, current map/mode and player count when available;
- lastSeenAt, heartbeatFresh and agentCredentialActive (boolean only; no credential material);
- publicListing configuration (enabled, address, game/query ports, capacity, region, password protection and tags).

The response must never include Agent credentials, token digests or other authentication material. The list is owner-scoped by the authenticated account; a public directory listing is not an ownership mechanism.

## 8. Owner commands, acknowledgement and result

### POST /v1/community-servers/{communityServerId}/commands

Owner-authenticated Manager request. Requires an `Idempotency-Key` header (1–128 characters).

Request:
- operation: server.start | server.stop | server.restart | server.status.refresh
- parameters: optional object; empty for start/status.refresh, `{ gracefulTimeoutSeconds: integer }` for stop/restart, constrained to 1–120

Success response:
- commandId
- status: queued | existing

Reusing the same idempotency key with the same operation and parameters returns the existing command. Reusing it with different content returns 409. The Backend verifies server ownership before inserting the command.

### GET /v1/community-servers/{communityServerId}/commands/{commandId}

Owner-authenticated status read. Returns `command` with commandId, operation, parameters, status, resultCode, safeMessage, createdAt, expiresAt, deliveredAt, startedAt and completedAt. The Backend verifies that the authenticated account owns the server; a command belonging to another account is returned as 404. The route accepts no query parameters.

### POST /v1/community-agent/commands/{commandId}/ack

Request:
- processGeneration
- state: accepted | rejected
- reasonCode: optional bounded machine-readable code

### POST /v1/community-agent/commands/{commandId}/result

Request:
- processGeneration
- state: running | succeeded | failed
- startedAt: optional Agent timestamp for diagnostics only
- completedAt: optional Agent timestamp for diagnostics only
- resultCode: bounded enum/string
- safeMessage: optional redacted, bounded diagnostic text

Backend timestamps remain authoritative for audit and ordering. Agent timestamps are informational only.

Command state model:
queued -> delivered -> accepted -> running -> succeeded | failed
queued/delivered -> expired | cancelled
delivered -> rejected

A transport timeout is not a command failure. The Manager queries Backend command state. Agent persists command IDs and terminal outcomes durably enough to survive process restart; a repeated command ID returns the stored state and is never executed twice.

Backend enforces user authorization, per-server ownership, rate limits, idempotency and append-only audit records before dispatch. Browser clients cannot call Agent routes directly.

## 9. Error model

All error responses use:
- errorCode: stable machine-readable identifier
- message: safe human-readable text
- requestId: opaque correlation identifier

Expected HTTP handling:
- 400: malformed or schema-invalid request; do not retry unchanged.
- 401: credential invalid/revoked; stop and require re-enrollment.
- 403: operation/protocol forbidden; stop command processing and report configuration error.
- 409: stale generation, sequence conflict or command state conflict; reconcile with Backend before retry.
- 429: rate limited; respect `Retry-After` (current Backend sends 60 seconds).
- 5xx/network timeout: retry with bounded exponential backoff and jitter.

No error body may contain secrets, stack traces, raw environment variables or filesystem contents.

## 10. Agent operational behavior

- Continue running the local game server if Backend connectivity is lost, unless the owner explicitly configured a separate local policy.
- Do not build an unbounded offline command queue.
- Never execute expired commands.
- Persist command deduplication state across Agent restarts.
- Use fixed executable paths and argument arrays; never invoke a shell with browser- or Backend-provided free-form text.
- Restrict Agent filesystem access and process privileges to the minimum required.
- Do not run as root where the platform permits a dedicated unprivileged service account.
- Keep logs bounded and redact credentials, pairing codes and sensitive host data.
- Agent self-update is not included in v1. Server package update is a separate signed-artifact workflow and must not be implemented until integrity verification and rollback are specified.

## 11. Initial command parameter schemas

- server.start: empty object.
- server.stop: { gracefulTimeoutSeconds: integer, bounded by Backend policy }.
- server.restart: { gracefulTimeoutSeconds: integer, bounded by Backend policy }.
- server.update: { releaseChannel: allowlisted enum, targetVersion: optional validated release identifier }. Disabled until signed artifact verification, disk-space checks and rollback are implemented.
- server.status.refresh: empty object.

The Agent must validate parameters independently even after Backend validation.

## 12. Operational defaults proposed for first load test

- Long-poll wait: 25 seconds.
- One outstanding poll request per Agent.
- One outstanding lifecycle command per server.
- Delivery lease: 30 seconds; unacknowledged commands may be redelivered with the same `commandId`.
- Bounded reconnect backoff with jitter; exact min/max values configured centrally.
- Current Backend advertises a 15-second heartbeat interval; make it centrally configurable before production. Stale timeout remains a Backend-side policy.
- Maximum request/response sizes and per-credential rate limits must be set before deployment and tested under load.

These are starting defaults, not proven capacity limits.

## 13. Release gates

Before public release:
1. Complete protocol/implementation parity and resolve remaining release blockers.
2. Run migrations and integration tests against PostgreSQL 19, including concurrent enrollment, replay, duplicate commands, stale generations, revocation and disconnect timeouts.
3. Implement the Agent binary with secure credential storage, process supervision and durable command deduplication on supported OS.
4. Enforce the same command parameter schemas independently in the Agent.
5. Define signed server update artifacts and rollback before enabling server.update.
6. Load-test long polling, heartbeats and command dispatch before publishing performance claims.

## 14. Implementation truth

The Backend repository contains a partial implementation of pairing, enrollment, Agent authentication, heartbeat, long polling, command acknowledgement/results and owner command persistence. Backend PR #88 adds the publicListing heartbeat extension, owner-scoped server list, owner lifecycle command create/status routes, and owner Agent credential revoke/rotate routes; these changes remain in a draft PR and are not released or production-verified. The Agent binary, VPS process execution, secure local credential storage, durable Agent-side command deduplication and signed server-update workflow are not implemented. No production readiness or capacity claim is made.

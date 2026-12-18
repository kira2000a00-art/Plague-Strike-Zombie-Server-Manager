# Community VPS Agent Protocol v1 — RFC

Status: v1 protocol contract under active implementation. Backend implementation is partial and not release-ready; the Agent binary is not implemented. This RFC applies only to owner-operated Community Dedicated Servers, never to the official matchmaking fleet.

## 1. Transport decision

Version 1 uses outbound HTTPS polling. The current Backend implementation responds immediately; long polling is a future protocol enhancement, not an implemented behavior.

- Agent initiates every connection to the configured Backend HTTPS origin.
- TLS certificate and hostname validation are mandatory. No insecure fallback.
- No inbound management port is opened on the VPS.
- The Agent maintains at most one outstanding command-poll request per registered server identity.
- Current Backend poll requests are immediate (no 25-second hold). The Agent uses a bounded polling interval and bounded exponential backoff with jitter after network errors.
- Backend responses are bounded in size. Agent applies connect, response and total-operation timeouts.
- HTTP/2 may be used when available, but HTTP/1.1 compatibility is retained.
- WebSocket, MQTT and browser-to-Agent connections are out of scope for v1.

A 25-second long-poll wait and 30-second delivery lease are proposed enhancements only. The current Backend `main` and owner API branch do not implement either behavior. The separate `feature/community-agent-control-plane` branch contains a delivery-lease proposal, but it is not merged and its migrations conflict with other branches; do not assume that lease is available.

## 2. Base URL and versioning

The production origin is supplied by the signed/verified Agent installation configuration and must use HTTPS. No production hostname is fixed in this RFC.

Agent routes are prefixed with /v1/community-agent. Owner control routes use /v1/community-servers/{communityServerId}.

Content type: application/json; charset=utf-8.

Unknown major protocol versions are rejected. Additive optional fields may be introduced within v1; changing field meaning or required fields requires a new protocol version.

## 2.1 Agent implementation compatibility gate

The Go transport client currently present on Backend branch `feature/community-agent-control-plane` is an older, incompatible enrollment implementation. It sends only `protocolVersion` and `pairingCode`, and expects Backend to return `agentCredential`. The current Backend owner API branch instead requires a client-generated `enrollmentIdempotencyKey` and `agentCredential` in the request, and does not return the secret.

Do not integrate or release that Go client until its request/response types and tests are updated to this RFC. The Go module also lacks durable enrollment state, protected credential storage and command deduplication; transport tests alone do not make it deployable.

## 3. Enrollment

### Owner workflow

1. Owner signs in to the Manager and requests a pairing challenge for a new community server.
2. Backend returns a short-lived challenge and displays it once.
3. Before sending any enrollment request, Agent generates a high-entropy credential and a UUID `enrollmentIdempotencyKey`, then durably stores the pairing code, idempotency key and credential in protected local storage.
4. Agent redeems the challenge over TLS using those exact values.
5. Backend atomically consumes the challenge, creates the Community Server and credential, and records an immutable idempotency binding.
6. Agent begins heartbeat/polling using the credential it already holds locally.

### POST /v1/community-agent/pairing-challenges

Owner-authenticated Manager request. Cookie sessions require Origin and CSRF validation.

Request:
- `serverLabel`: trimmed display name, 1–80 characters

Success response:
- `challengeId`
- `pairingCode`: one-time secret, shown once
- `expiresAt`: Backend timestamp

### POST /v1/community-agent/enroll

Unauthenticated except for the one-time pairing challenge.

Exact request:
- `protocolVersion`: string `"1"`
- `pairingCode`: one-time secret matching `pszp_<43 base64url characters>`
- `enrollmentIdempotencyKey`: UUID generated once by Agent and persisted before the first request
- `agentCredential`: client-generated secret matching `psza_<43 base64url characters>` (32 random bytes, base64url without padding)

Success response:
- `communityServerId`
- `credentialId`
- `protocolVersion`: JSON number `1`

The response deliberately does **not** return `agentCredential`: Agent already generated and persisted it. Backend stores only its SHA-256 digest.

### Lost-response recovery and idempotency

- Retry with the exact same pairing code, `enrollmentIdempotencyKey` and `agentCredential`. Do not generate a replacement token or key for a retry.
- Backend serializes requests by idempotency key and checks the committed enrollment record before checking whether the pairing challenge is still unused. A retry after a successful commit therefore returns the same `communityServerId` and `credentialId`, even though the challenge has been consumed.
- The idempotency record binds the key to both the pairing-code digest and credential digest. Reusing the key with a different code or token returns `409 ENROLLMENT_IDEMPOTENCY_CONFLICT`.
- If the credential or server has since been revoked, retry returns `409 ENROLLMENT_CREDENTIAL_SUPERSEDED`; it does not reactivate the credential.
- A different idempotency key cannot redeem an already-consumed challenge.
- If the Agent loses its local credential/key state before recovery, the existing token cannot be reconstructed from Backend storage. Owner must revoke the old installation/credential and create a new pairing challenge for a new enrollment. Do not attempt recovery using only a claimed server ID.

Security and current limitations:
- Pairing code is generated using a cryptographically secure random generator, shown once, short-lived (currently 600 seconds), single-use and rate-limited.
- Pairing code and Agent credential are stored as digests only.
- The Agent must protect and durably persist its generated credential and idempotency tuple before network transmission. The Agent binary and this local secure-storage behavior are not yet implemented.
- Enrollment currently has no stable VPS/Agent Installation ID and no database uniqueness rule preventing the same physical/virtual VPS from being enrolled again using a newly issued pairing challenge. Do not use MAC addresses, hostnames, CPU serials or other hardware fingerprints as identity.
- A future Installation ID must be a random client-generated UUID protected by a client-held private key or equivalent proof of possession. The ID alone must never authorize account/server takeover. Its ownership, re-pairing, snapshot-clone and multi-server-per-Agent semantics must be specified before adding a uniqueness constraint or changing the v1 wire contract.
- Concurrent redemption of the same pairing challenge is serialized by the challenge row lock; at most one new server enrollment commits.
- Never log request bodies, pairing codes or credentials. Enrollment uses HTTPS and must not follow redirects to a different origin.

## 4. Agent authentication

After enrollment, every Agent request includes:

Authorization: Bearer <agentCredential>

The credential must be stored outside the repository and outside ordinary logs. The Backend resolves communityServerId from the credential record; it must ignore any client-supplied owner ID or identity override.

Credential revocation takes effect server-side. A 401 response means credential invalid/revoked and the Agent stops polling; it must not repeatedly retry with the same credential. A 403 means authenticated identity lacks permission for the requested protocol operation and is treated as a terminal configuration error until corrected.

Credential revocation and rotation have been implemented on Backend branch `fix/community-agent-owner-api`, but are not present in Backend `main`. The exact branch-only contract is documented in section 4.2 below. Manager must not call these routes in a released build until the Backend branch has passed executable CI, review, migration reconciliation and release.

## 4.1 Owner server discovery

The Manager uses the authenticated owner API; it must not query the Community Agent directly.

### GET /v1/community-servers?limit=50

- Requires an authenticated user session.
- `limit` is optional, defaults to 50, and must be an integer from 1 through 100.
- The response is `{ "servers": [...] }`.
- Each list item contains: `communityServerId`, `displayName`, `createdAt`, `lastSeenAt`, `agentVersion`, `protocolVersion`, `processState`, `build`, `map`, `mode`, `playerCount`, `cpuPercent`, `memoryBytes`, and `diskFreeBytes`.
- Only non-revoked servers owned by the authenticated account are listed.
- The Backend must derive the account ID from the session, never from query parameters or request JSON.

### GET /v1/community-servers/{communityServerId}

- Requires an authenticated user session.
- The Backend applies the same owner predicate as the list endpoint.
- A server not owned by the authenticated account is returned as `404 COMMUNITY_SERVER_NOT_FOUND`, not disclosed as belonging to another account.
- The response is `{ "server": { ... } }`; detail fields match the list fields and include `credentialStatus: active | revoked | missing`.
- A revoked server remains visible through detail so the owner can inspect its state; it is omitted from the active list.

Implementation status: these read endpoints have been added on Backend branch `fix/community-agent-owner-api`; they are not yet merged into Backend `main`. Manager must treat them as unavailable until that branch is reviewed, tested and released.

## 4.2 Agent credential lifecycle

Credential operations are owner-only Backend routes. The Manager must never call the VPS Agent directly.

### POST /v1/community-servers/{communityServerId}/agent-credential/revoke

Request body:

```json
{ "confirm": true }
```

- Requires an authenticated owner session.
- Cookie sessions require an exact allowlisted HTTPS Origin and CSRF proof.
- Repeated revocation is safe and returns `revoked` or `already_revoked`.
- The credential is revoked in PostgreSQL. The Community Server record itself is not deleted or revoked.
- Queued, delivered, accepted, and running commands are terminalized as cancelled in the same transaction.
- For queued commands the audit outcome is `not_started`. For delivered/accepted/running commands it is `execution_unknown`: credential revocation cannot prove that an operation did not already execute.
- The response includes `cancelledCommands` and `activeCommandOutcome: unknown_for_delivered_or_running`.

### POST /v1/community-servers/{communityServerId}/agent-credential/rotate

Request headers:
- `Idempotency-Key`: required, 1–128 characters matching `[A-Za-z0-9._:-]`.

Request body:

```json
{
  "confirm": true,
  "agentCredential": "psza_<43 base64url characters>"
}
```

- The Manager generates `agentCredential` using the browser Web Crypto API (`crypto.getRandomValues`, 32 random bytes, base64url without padding, prefixed with `psza_`).
- The Manager retains the plaintext token locally until the operation is acknowledged and the owner has copied it to the Agent installation.
- Backend stores only the SHA-256 digest; it never stores the plaintext credential.
- A retry must reuse the exact same token and Idempotency-Key. The Backend returns the existing credential result if the credential remains active.
- Reusing the same key with a different token returns `409 IDEMPOTENCY_KEY_CONFLICT`.
- If a later rotation has superseded the token, a retry returns `409 ROTATION_CREDENTIAL_SUPERSEDED`; the Manager must generate a new token and key.
- Rotation revokes the previous credential, creates the replacement, cancels active commands, and writes audit events in one transaction.
- A successful first rotation returns HTTP 201; an idempotent retry returns HTTP 200.
- Never place the token in URLs, logs, analytics, telemetry, or persistent browser storage. Display it only as a one-time secret for installation.

The Backend implementation is on branch `fix/community-agent-owner-api`, not yet merged into `main`. These routes must be treated as unavailable until the branch is reviewed, tested, and released.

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

The current Backend responds immediately; this request is not held open. Backend returns either:
- `commands: []` when no work is available; or
- one command object, initially limiting v1 to one outstanding lifecycle command per server.

The current Backend `main` and owner API branch do not implement a delivery lease: once a command is marked delivered, a lost poll response is not automatically redelivered. A separate feature branch contains a 30-second lease implementation, but it is not merged. Even with a lease, redelivery is not exactly-once execution; the Agent must durably deduplicate by `commandId` and reconcile an operation that may have executed before a crash.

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

## 7. Owner commands, acknowledgement and result

### POST /v1/community-servers/{communityServerId}/commands

Owner-authenticated Manager request. Requires an `Idempotency-Key` header (1–128 characters).

Request:
- operation: server.start | server.stop | server.restart | server.status.refresh
- parameters: optional object; empty for start/status.refresh, `{ gracefulTimeoutSeconds: integer }` for stop/restart, constrained to 1–120

Success response:
- commandId
- status: queued | existing

Reusing the same idempotency key with the same operation and parameters returns the existing command. Reusing it with different content returns 409. The Backend verifies server ownership before inserting the command.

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

## 8. Error model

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

## 9. Agent operational behavior

- Continue running the local game server if Backend connectivity is lost, unless the owner explicitly configured a separate local policy.
- Do not build an unbounded offline command queue.
- Never execute expired commands.
- Persist command deduplication state across Agent restarts.
- Use fixed executable paths and argument arrays; never invoke a shell with browser- or Backend-provided free-form text.
- Restrict Agent filesystem access and process privileges to the minimum required.
- Do not run as root where the platform permits a dedicated unprivileged service account.
- Keep logs bounded and redact credentials, pairing codes and sensitive host data.
- Agent self-update is not included in v1. Server package update is a separate signed-artifact workflow and must not be implemented until integrity verification and rollback are specified.

## 10. Initial command parameter schemas

- server.start: empty object.
- server.stop: { gracefulTimeoutSeconds: integer, bounded by Backend policy }.
- server.restart: { gracefulTimeoutSeconds: integer, bounded by Backend policy }.
- server.update: { releaseChannel: allowlisted enum, targetVersion: optional validated release identifier }. Disabled until signed artifact verification, disk-space checks and rollback are implemented.
- server.status.refresh: empty object.

The Agent must validate parameters independently even after Backend validation.

## 11. Operational defaults proposed for first load test

- Long-poll wait: 25 seconds (proposed; not implemented).
- One outstanding poll request per Agent.
- One outstanding lifecycle command per server.
- Delivery lease: 30 seconds (proposed on an unmerged branch; not available on Backend `main`).
- Bounded reconnect backoff with jitter; exact min/max values configured centrally.
- Current Backend advertises a 15-second heartbeat interval; make it centrally configurable before production. Stale timeout remains a Backend-side policy.
- Maximum request/response sizes and per-credential rate limits must be set before deployment and tested under load.

These are starting defaults, not proven capacity limits.

## 12. Release gates

Before public release:
1. Complete protocol/implementation parity and resolve remaining release blockers.
2. Run migrations and integration tests against PostgreSQL 19, including concurrent enrollment, replay, duplicate commands, stale generations, revocation and disconnect timeouts.
3. Implement the Agent binary with secure credential storage, process supervision and durable command deduplication on supported OS.
4. Enforce the same command parameter schemas independently in the Agent.
5. Define signed server update artifacts and rollback before enabling server.update.
6. Load-test long polling, heartbeats and command dispatch before publishing performance claims.

## 13. Implementation truth

Backend `main` contains partial pairing/enrollment, Agent authentication, heartbeat, immediate command polling, command acknowledgement/results and owner command Store logic. Backend branch `fix/community-agent-owner-api` adds owner server discovery, owner command HTTP routes, credential revoke/rotation, cancellation/audit transactions and related tests. Those branch-only changes have not passed executable CI and are not released. The Agent binary, VPS process execution, secure local credential storage, durable Agent-side command deduplication/reconciliation, 25-second long polling and delivery leases are not implemented on `main`. No production readiness or capacity claim is made.

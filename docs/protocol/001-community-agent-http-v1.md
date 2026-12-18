# Community VPS Agent Protocol v1 — RFC

Status: concrete protocol proposal for review. Not implemented. This RFC applies only to owner-operated Community Dedicated Servers, never to the official matchmaking fleet.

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

The 25-second poll wait is a protocol proposal, not a measured performance result. It can be adjusted after load testing.

## 2. Base URL and versioning

The production origin is supplied by the signed/verified Agent installation configuration and must use HTTPS. No production hostname is fixed in this RFC.

All routes are prefixed with /v1/community-agent.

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

### POST /v1/community-agent/enroll

Unauthenticated except for the one-time pairing challenge.

Request:
- protocolVersion: "1"
- pairingCode: one-time secret

Success response:
- communityServerId: opaque server identifier
- agentCredential: high-entropy bearer secret, returned once
- credentialId: opaque credential identifier
- credentialExpiresAt: timestamp, if credentials are expiring
- heartbeatIntervalSeconds: server-configured positive integer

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

Credential revocation takes effect server-side. A 401 response means credential invalid/revoked and the Agent stops polling; it must not repeatedly retry with the same credential. A 403 means authenticated identity lacks permission for the requested protocol operation and is treated as a terminal configuration error until corrected.

## 5. Heartbeat

### POST /v1/community-agent/heartbeat

Request:
- protocolVersion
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
- nextHeartbeatSeconds: positive server-configured integer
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
- protocolVersion
- processGeneration
- lastAcknowledgedSequence: optional unsigned integer

The request may be held open for up to 25 seconds. Backend returns either:
- commands: [] when no work is available; or
- one command object, initially limiting v1 to one outstanding lifecycle command per server.

Command object:
- commandId: globally unique opaque identifier
- communityServerId
- operation: server.start | server.stop | server.restart | server.update | server.status.refresh
- issuedAt: Backend timestamp
- expiresAt: Backend timestamp
- idempotencyKey
- parameters: operation-specific object, strictly schema-validated
- protocolVersion

Backend must never send arbitrary shell text, executable paths or scripts. The Agent must reject unknown operations and unknown required parameters.

Lifecycle commands for one server are serialized. A conflicting command is not dispatched while another lifecycle command is accepted/running.

## 7. Acknowledgement and result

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
- 429: rate limited; respect Retry-After.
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

- Long-poll wait: 25 seconds.
- One outstanding poll request per Agent.
- One outstanding lifecycle command per server.
- Bounded reconnect backoff with jitter; exact min/max values configured centrally.
- Heartbeat interval and stale timeout are Backend configuration, not hardcoded assumptions in the UI.
- Maximum request/response sizes and per-credential rate limits must be set before deployment and tested under load.

These are starting defaults, not proven capacity limits.

## 12. Release gates

Before implementation:
1. Confirm Backend owner authentication/session contract and ownership data model.
2. Add community Agent credential storage, enrollment, revocation and rotation in Backend.
3. Add schema validation and rate limiting to all Agent endpoints.
4. Add durable command queue, idempotency constraints, audit log and command state transitions.
5. Add integration tests for concurrent enrollment, replay, duplicate commands, stale generations, revocation and timeouts.
6. Implement Agent secret storage and durable command deduplication on supported OS.
7. Define signed server update artifacts and rollback before enabling server.update.
8. Load-test long polling, heartbeats and command dispatch before publishing performance claims.

## 13. Implementation truth

This RFC is a protocol specification proposal only. No endpoint, credential, Agent binary, VPS command execution or live Backend integration is implemented by this document.

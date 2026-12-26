# Community VPS Server Agent — control-plane contract proposal

Status: design proposal only. This document does not describe implemented endpoints or a deployed Agent.

## 1. Scope and separation

The Community VPS Agent is a separately installed process on a server owner's machine. It manages only the local Plague-Strike-Zombie Community Dedicated Server process and reports that community instance to the Server Manager Backend.

It is not the official matchmaking Dedicated Server lifecycle agent. The existing Backend contains official match allocation, admission, heartbeat and match-lease flows. Those credentials, permissions, routes and lifecycle rules must not be reused as community-owner control credentials.

The public Server Directory is read-only discovery data. A SteamID/server listing record is not proof of ownership and must never authorize management.

## 2. Trust model

- Browser UI: untrusted presentation client. It holds only the user's normal authenticated session and never receives Agent secrets.
- Backend: authority for account identity, server ownership, roles, pairing, command authorization, audit records and revocation.
- VPS Agent: machine-side executor. It authenticates as one registered community server and accepts only Backend-authorized, narrowly scoped operations.
- Game server process: local child process controlled by the Agent through a documented host adapter. The Agent must not expose an unauthenticated local admin port.

All network communication uses authenticated TLS. The selected v1 transport proposal is outbound HTTPS long polling, specified in [Community Agent HTTP Protocol v1](../protocol/001-community-agent-http-v1.md). The Agent initiates connections; no inbound management port is required on the VPS. This is a design decision for v1, subject to implementation review and load testing.

## 3. Pairing and identity lifecycle

Proposed owner flow:

1. An authenticated owner requests a pairing challenge in Server Manager.
2. Backend creates a cryptographically random, single-use pairing code with a short expiry and binds it to the requesting account and intended server registration.
3. Owner runs the Agent on the VPS and supplies the code through a local secure setup command or protected environment input.
4. Agent redeems the code over authenticated TLS.
5. Backend atomically consumes the challenge, creates a unique community server identity and issues a dedicated Agent credential.
6. Agent stores its credential in an OS-protected secret location or a root-readable file with restrictive permissions. It must never print the credential or include it in diagnostics.
7. Owner sees the new server in the Manager only after Backend confirms enrollment and the Agent reports a valid heartbeat.

Security requirements:
- Pairing code must be high entropy, short-lived, single-use, rate-limited and stored server-side as a digest.
- Redemption must be atomic; concurrent redemption attempts must not create multiple server identities.
- Pairing code must not be accepted in URLs, analytics, shell history or ordinary application logs.
- Agent credential must be revocable and rotatable without changing the user's account identity.
- Unpair/revoke must invalidate the credential server-side; the Agent must fail closed when its credential is rejected.
- Do not request or store the VPS root password, SSH password or cloud-provider credentials.

Exact pairing-code entropy/lifetime, credential format and rotation cadence must be fixed in Backend security configuration before implementation. The HTTP enrollment exchange is specified in [Community Agent HTTP Protocol v1](../protocol/001-community-agent-http-v1.md).

## 4. Agent registration and heartbeat

Each enrolled Agent is associated with one immutable Backend community-server ID. It must not choose or submit an arbitrary owner account ID on heartbeat or command acknowledgement.

Heartbeat should report only bounded operational facts required by the UI:
- Agent protocol version and software version;
- Agent process health;
- Dedicated Server process state: stopped, starting, running, stopping, failed, unknown;
- server build/version when available;
- current map/mode and player count only when supplied by a trusted local server adapter;
- CPU, memory and disk telemetry only if explicitly enabled and safely sampled;
- monotonic process generation and sequence number.

Backend requirements:
- authenticate the Agent credential and resolve the server identity from that credential;
- reject stale process generations and non-increasing sequence numbers;
- calculate lastSeenAt using Backend/database time, not an Agent-supplied timestamp;
- mark the Agent stale/offline after a server-defined heartbeat timeout;
- never interpret a heartbeat as proof that a player count, match result or game event is authoritative;
- avoid collecting hostnames, usernames, filesystem paths or other unnecessary host-identifying data.

A missed heartbeat changes displayed connectivity state; it does not silently delete or transfer ownership of a server.

## 5. Command model

The browser must not send shell commands or executable paths. It requests a typed operation through the Backend.

Initial candidate allowlist:
- server.start
- server.stop
- server.restart
- server.update
- server.status.refresh

Each command envelope should include:
- globally unique command ID;
- target community server ID;
- typed operation and strictly validated bounded parameters;
- Backend-issued creation and expiry times;
- idempotency key;
- authenticated authorization context recorded by Backend;
- protocol version.

The Agent must:
- accept commands only from the authenticated Backend channel;
- verify the target server ID and expiry;
- persist enough command state to reject duplicate/replayed command IDs across process restarts;
- enforce a local operation allowlist; never pass browser-provided text to a shell;
- use fixed executable paths and argument arrays, not shell interpolation;
- serialize conflicting lifecycle operations (for example, do not run two restarts concurrently);
- return an acknowledgement and a separate terminal result;
- report safe error codes, not secrets or raw environment data.

The Backend must authorize the requesting user against the exact server on every command, record an append-only audit event, apply rate limits and idempotency, and distinguish queued, accepted, running, succeeded, failed, expired and cancelled states. A browser timeout is not evidence that a command failed.

server.update is potentially disruptive. Its update source, signature verification, rollback strategy, disk-space checks and maintenance behavior require a separate reviewed update design before the operation is enabled.

## 6. Authorization and audit

Proposed minimum roles:
- owner: pair/unpair server, manage administrators, change all server settings and issue all allowed commands;
- administrator: operate an assigned server and manage only explicitly granted functions;
- viewer: read status, telemetry, player list and logs where permitted.

Role names and exact permission matrix are proposals, not existing Backend capabilities. Backend must enforce authorization server-side; hiding a button in the UI is not authorization.

Audit records should include actor account ID, server ID, action, command ID, timestamp, outcome and safe reason code. Do not store Agent credentials, pairing codes, raw command output containing secrets, or VPS login credentials in audit records.

## 7. Logs and console

The first release should expose bounded, read-only log retrieval from an allowlisted log source, with pagination/limits, redaction and retention rules.

An interactive arbitrary shell or unrestricted game-server console is out of scope for the first Agent contract. If game-specific console commands are later required, they must use a typed allowlist with per-command permissions and audit records. No web terminal or SSH proxy is implied by this design.

## 8. Failure and recovery behavior

- Backend unavailable: Agent retains no unbounded command backlog; it reports connectivity loss and continues local server operation unless a separately approved safety policy says otherwise.
- Agent restart: restore its identity securely, increment process generation, and resume heartbeat. Do not replay completed commands.
- Duplicate command: return the previously recorded state/result for the same command ID.
- Expired command: reject without execution.
- Credential revoked: stop accepting Backend commands and require owner re-enrollment.
- Local game process crash: report failed/stopped accurately; restart policy is a separate owner-configurable decision.
- Partial update: do not report success; update mechanism must provide integrity checks and a recovery/rollback plan.

## 9. Implementation gates

Before writing the Agent or adding Backend routes, approve:
1. transport and reconnect protocol;
2. pairing challenge and credential lifecycle;
3. database schema and unique constraints;
4. exact owner/admin/viewer permission matrix;
5. heartbeat schema and timeout state machine;
6. command state machine, idempotency and durable replay protection;
7. Agent packaging, supported OS/architecture and secret storage;
8. update integrity and rollback design;
9. audit, log redaction and retention policy.

Backend changes belong in the existing Backend repository and must include migrations and tests there. The Manager repository owns the browser UI and this integration specification; it must not fork or duplicate Backend business logic.

## 10. Current implementation truth

The Manager repository currently contains a frontend shell and architecture documentation only; it does not contain a Community Agent executable. Backend PR #88 currently proposes partial backend support on a draft, unmerged branch: owner pairing challenge/enrollment, Agent credentials and authentication, heartbeat (including public listing metadata), owner-scoped server listing, command polling/acknowledgement/results, owner lifecycle command submission/status lookup, and owner credential revoke/rotation. These changes are not merged, deployed or release-verified. The Agent executable, VPS process execution, secure local credential storage, durable Agent-side command deduplication, trusted game-server telemetry adapter and signed server-update workflow remain unimplemented.

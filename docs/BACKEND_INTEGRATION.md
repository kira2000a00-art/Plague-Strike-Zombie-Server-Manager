# Backend integration boundary

## Repositories

- Backend: `kira2000a00-art/Plague-Strike-Server`
- Server Manager: `kira2000a00-art/Plague-Strike-Zombie-Server-Manager`

The public Community Server Directory and the authenticated owner control plane are separate APIs. A public directory record is never proof of ownership.

## Current implementation status

The Backend `main` branch contains a partial Community Agent control plane:
- owner pairing challenge creation and Agent enrollment;
- Agent heartbeat, command polling, ACK and result routes;
- PostgreSQL-backed server, credential, command and audit records.

Backend branch `fix/community-agent-owner-api` contains additional, not-yet-merged owner routes:
- `GET /v1/community-servers`;
- `GET /v1/community-servers/{communityServerId}`;
- `POST /v1/community-servers/{communityServerId}/commands`;
- `POST /v1/community-servers/{communityServerId}/agent-credential/revoke`;
- `POST /v1/community-servers/{communityServerId}/agent-credential/rotate`.

These routes reuse Backend session authentication and cookie CSRF validation. Server ownership is checked in PostgreSQL using the authenticated account ID; it is never accepted from request JSON.

| Capability | Current evidence | Status |
|---|---|---|
| Public server directory | Backend `GET /v1/servers`, `GET /v1/servers/status` | Exists separately |
| Owner session and CSRF | Backend session runtime injected into owner handler | Branch-only integration |
| Agent pairing/enrollment | Backend Community Agent handler and migrations 055–056 | Partial on `main` |
| Agent heartbeat/poll/ACK/result | Backend Community Agent handler and Store | Partial on `main` |
| Owner server list/detail | Owner-scoped PostgreSQL queries and GET routes | Branch-only |
| Start/stop/restart/status commands | Owner API + transactional command Store | Branch-only |
| Credential revoke/rotation | Atomic Store transactions, audit events and idempotent rotation | Branch-only |
| Agent local supervisor, durable journal and command executor | Not present in audited Backend `main` | Not implemented |
| Manager live UI integration | No live owner API client or connected UI flow confirmed | Not implemented |
| Admins, bans and live console | No complete Backend contract | Not implemented |

## Agent installation topology and Go client compatibility

The current Backend schema treats each `community_servers` row as one Agent-authenticated managed server. It does not yet represent one VPS installation supervising multiple game-server instances.

Backend branch `fix/community-agent-owner-api` now has an architecture decision record at `docs/architecture/069-community-agent-installation-identity.md`. It recommends separating Agent installation identity from managed server-instance identity, using a random installation UUID plus proof of possession, and explicitly handling disk clones. This is design only; no installation table or stable Installation ID is implemented.

The Go client on `feature/community-agent-control-plane` is incompatible with the newer Backend enrollment contract: it sends only the pairing code and expects the Backend to return the credential. Do not integrate it until it sends the client-generated credential and idempotency key and persists them securely before the first request.

## Enrollment recovery and identity boundary

Backend branch `fix/community-agent-owner-api` already implements idempotent enrollment recovery:
- `POST /v1/community-agent/enroll` requires `protocolVersion: "1"`, `pairingCode`, a client-persisted UUID `enrollmentIdempotencyKey`, and a client-generated `agentCredential`.
- Agent must persist the credential and the exact retry tuple before sending the first request. The Backend stores only the pairing-code and credential SHA-256 digests.
- A retry with the same key, pairing code and credential returns the original `communityServerId` and `credentialId`, including after the first transaction committed but its HTTP response was lost.
- Reusing the key with a different pairing code or credential returns a conflict. Reusing a consumed pairing code with a different key does not create a second server.
- Migration `069_community_agent_enrollment_recovery.sql` adds immutable enrollment bindings and supporting foreign keys/indexes. Its number is provisional and must be reconciled with other migration branches before application.

Not implemented: a stable VPS/Agent Installation ID or duplicate-installation detection across separately issued pairing challenges. The Agent executable and protected local persistence are also not implemented. Do not claim that repeated enrollment of the same VPS is blocked. Do not use hardware fingerprints. Any future installation identity must be random, backed by proof of possession, and must not authorize ownership transfer by ID alone.

## Credential lifecycle contract

- Credential secrets use the `psza_` prefix and 32 random bytes encoded as unpadded base64url.
- The Manager generates rotation tokens with browser Web Crypto and sends them only over HTTPS.
- Backend persists SHA-256 digests, never plaintext tokens.
- A rotation retry must reuse the same token and `Idempotency-Key`; a different token with the same key is a conflict.
- Credential rotation and revocation lock the owning server row, revoke the old credential, cancel active commands, and write audit records in one transaction.
- A queued command is recorded as not started. A delivered, accepted or running command is cancelled with an `execution_unknown` audit outcome because the Backend cannot prove that the operation did not already execute.
- A credential change does not delete or revoke the Community Server record.

## Integration rules

- Do not reuse official matchmaking server credentials as community owner credentials.
- Do not expose internal orchestrator HMAC routes to browsers.
- Do not treat a public directory record or Steam server-list record as proof of server ownership.
- Do not send privileged commands directly from the browser to a VPS.
- Do not display simulated online status, player counts, CPU, memory or command success.
- The Backend must authenticate the owner, authorize the exact server, record an audit event and relay only allowlisted commands to an authenticated Agent.
- Do not mark the Agent control plane release-ready until the local Agent supervisor, secure credential storage, durable command journal, executor, recovery and end-to-end tests exist.
- Do not connect the Manager UI to these endpoints until the Backend branch has passed CI/review and has been released.

## Next integration gate

1. Complete Backend static review and executable CI for the owner API branch.
2. Reconcile provisional migrations 067–069 with the other Backend branches' migrations 057–066 before applying them to any shared database.
3. Complete the Agent-side secure token installation and durable command execution/reconciliation.
4. Implement the Manager API client and UI against the released contract.
5. Verify two-account isolation, credential rotation/revocation races, lost-response retries, and real PostgreSQL 19 behavior.

No production integration or successful test execution is claimed by this document.

## Go transport compatibility audit (18 Dec 2026)

A source-level endpoint comparison is recorded in Backend `docs/architecture/070-community-agent-v1-transport-compatibility-audit.md` (branch `fix/community-agent-owner-api`). It confirms two release blockers in the current Go transport branch: enrollment request/response shapes are obsolete, and Go expects `errorCode/message/requestId` while Backend currently emits `{ error: "..." }`. The audit also records that command-result timestamps are accepted by the HTTP handler but are not forwarded to the Store. Heartbeat, poll, ACK and the remaining result fields are structurally aligned in the reviewed source; this is not runtime test evidence. The Agent remains non-deployable until the enrollment contract, secure durable credential persistence, command journal and supervisor are implemented and tested.

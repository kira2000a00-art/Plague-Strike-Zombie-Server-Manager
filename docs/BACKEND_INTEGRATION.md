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

**Approved target topology (2026-12-18): one VPS/host = one Agent installation; one Agent installation = multiple managed game-server instances.** Each instance has its own `communityServerId`, process generation, lifecycle and command/audit scope. The Agent installation has a separate random `installationId` and key pair. One Agent may manage multiple game servers on the same VPS; managing servers across multiple VPSs with one Agent is out of scope.

Backend branch `fix/community-agent-owner-api` records this decision in `docs/architecture/069-community-agent-installation-identity.md`. This is an approved target, not current runtime behavior. Current Backend still binds an Agent credential directly to one `community_servers` row. The target requires a parent installation record, child server records, installation-authenticated Agent requests and explicit `communityServerId` scoping for every heartbeat, poll, ACK and result operation. PostgreSQL, API, Go Agent and Manager contracts must change together. No schema migration or runtime implementation is claimed yet.

The Go client on `feature/community-agent-control-plane` is incompatible with the newer Backend enrollment contract: it sends only the pairing code and expects the Backend to return the credential. Do not integrate it until it sends the client-generated credential and idempotency key and persists them securely before the first request.

## Enrollment recovery and identity boundary

Backend branch `fix/community-agent-owner-api` already implements idempotent enrollment recovery:
- `POST /v1/community-agent/enroll` requires `protocolVersion: "1"`, `pairingCode`, a client-persisted UUID `enrollmentIdempotencyKey`, and a client-generated `agentCredential`.
- Agent must persist the credential and the exact retry tuple before sending the first request. The Backend stores only the pairing-code and credential SHA-256 digests.
- A retry with the same key, pairing code and credential returns the original `communityServerId` and `credentialId`, including after the first transaction committed but its HTTP response was lost.
- Reusing the key with a different pairing code or credential returns a conflict. Reusing a consumed pairing code with a different key does not create a second server.
- Migration `069_community_agent_enrollment_recovery.sql` adds immutable enrollment bindings and supporting foreign keys/indexes. Its number is provisional and must be reconciled with other migration branches before application.

Not implemented: the approved stable Agent Installation ID, parent/child installation topology, installation-authenticated Agent protocol, or duplicate-installation detection across separately issued pairing challenges. The Agent executable and protected local persistence are also not implemented. Do not claim that repeated enrollment of the same VPS is blocked. Do not use hardware fingerprints. Any future installation identity must be random, backed by proof of possession, and must not authorize ownership transfer by ID alone.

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

## PostgreSQL and protocol redesign gate

Backend branch `fix/community-agent-owner-api` contains `docs/architecture/071-community-agent-multi-server-schema-impact.md`, a design-only audit of the approved one-Agent-to-many-server topology. It identifies the required identity-boundary change: Agent credentials move from individual `community_servers` rows to a parent Agent installation; commands, process generations, telemetry and audit remain scoped to each child server instance. Pairing must enroll the VPS installation, while owner-authorized server provisioning becomes a separate operation. Agent heartbeat/poll/ACK/result requests must name a child `communityServerId`, and Backend must verify that it belongs to the authenticated installation. No migration, API implementation or database change has been made. Migration numbering, existing-row backfill, key proof protocol, revocation/fencing and PostgreSQL 19 integration tests remain release gates.

## Migration history blocker

Backend branch `fix/community-agent-owner-api` now records a source-only migration-history audit at `docs/architecture/072-community-agent-migration-history-reconciliation.md`. The reviewed refs show a version collision: the older `feature/community-agent-control-plane` branch has migration 057 for owner-command rate limiting, while the current owner API branch carries the same logical change as migration 067. The older branch also has migration 058 for command delivery leases, absent from `main` and the current owner API branch. Versions 059–066 were not found in the three inspected refs; this does not prove they were never applied in any environment. The migration runner rejects applied versions missing from the checked-out migration set, so no topology migration should be authored or applied until branch history and any target `schema_migrations` ledgers are reconciled. No database was queried or changed.
The extended branch review also found command-delivery lease recovery only on `feature/community-agent-control-plane` (migration 058 plus matching Store logic and a focused test). It is absent from `main` and the current owner API branch. This feature must be deliberately ported or explicitly deferred; it must not be assumed present. The 057/067 rate-limit changes are semantically duplicate; preserve the exact historical version/file/checksum required by each supported database ledger rather than inventing a third copy or assuming one version substitutes for the other.

## Delivery Lease port audit (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records the source audit at `docs/architecture/073-community-agent-delivery-lease-port-audit.md`. The old feature branch contains a 30-second lease and attempt counter: an unacknowledged delivered command can be redelivered after lease expiry, including after the HTTP poll response was lost. It also fences delivery to the current process generation. The current owner API branch has no lease columns or redelivery path.

The feature is recommended for selective porting, not wholesale branch merge. The current owner API's server -> credential -> command lock order, credential rechecks, revoke/rotate cancellation, and race tests must be preserved. The future migration constraint requires a non-NULL lease only for `delivered`; therefore every transition to accepted/rejected/running/succeeded/failed/expired/cancelled must clear the lease atomically. This includes credential-change cancellation, which is not part of the old implementation.

Lease recovery is at-least-once, not exactly-once. The Agent needs a durable command journal and idempotent execution keyed by command ID before this can be considered safe for production. The old 30-second implementation has no renewal, backoff or max-attempt policy. Migration 058 remains absent from the current owner API branch and must not be applied until migration-ledger reconciliation is complete. No schema/runtime change or database operation was performed by this audit.

### Command expiry follow-up

The follow-up source audit recorded in Backend `docs/architecture/073-community-agent-delivery-lease-port-audit.md` found no Community Agent command-expiry task in the inspected PostgreSQL maintenance allowlist/runner. Current lazy expiry occurs during poll for queued commands and during ACK/result for the addressed command; accepted/running commands can remain nonterminal after `expires_at` if the Agent stops communicating. This is a control-plane reconciliation gap, not evidence that such commands are redelivered.

Before release, Backend needs a bounded, repeatable expiry worker with row locking, safe multi-replica behavior, audit outcomes distinguishing not-started from execution-unknown, and race tests against credential revoke/rotate and ACK/result. Expiry must not be represented as proof that a real game-server process was stopped. This worker is not implemented.
The existing Backend maintenance entry point is a one-shot CLI requiring explicit `--dry-run` or `--apply`; the reviewed source does not establish automatic recurring scheduling. A future expiry worker must preserve server -> command lock order (lock a bounded set of server rows before their expired command rows), rather than locking command rows first and then servers.
A further restart edge case is recorded in Backend audit 073: after an Agent process-generation change, an old-generation Agent cannot report a result, and a new-generation Agent cannot report a command whose `delivered_process_generation` still names the old generation. For `accepted/running` commands the delivery lease has already been cleared, so they are not redelivered. Without a reconciliation worker these commands can remain stuck indefinitely after expiry. Recovery must record execution uncertainty; it must not silently requeue a possibly executed operation or claim that the process was stopped.

## Command state-transition matrix (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records the consolidated source audit in `docs/architecture/074-community-agent-command-state-transition-matrix.md`. It maps owner creation, poll delivery, ACK acceptance/rejection, running and terminal results, lazy expiry, and credential revoke/rotate cancellation. It distinguishes persisted command status from audit outcome and from execution uncertainty.

Additional current-branch findings:
- Expiry during poll/ACK/result changes command status to `expired`, but the inspected paths do not append a dedicated expiry audit event.
- The current revoke/rotate Store classifies `queued` as `not_started` and `delivered/accepted/running` as `execution_unknown`. The revoke HTTP response currently describes only delivered/running as unknown; align this wording before release.
- ACK/result lazy expiry is applied to the addressed command before the subsequent generation-filtered lookup. This side effect must be covered by tests and reviewed when expiry handling is redesigned.
- A process-generation replacement can strand `accepted/running` commands: the old generation is fenced, the new generation does not match the command's delivery generation, and there is no background reconciler.

Required before release: explicit expiry audit semantics, restart reconciliation that never silently retries uncertain side effects, a bounded multi-replica-safe expiry/recovery worker, and database-backed tests for every transition and race. No runtime code, migration, or database was changed by this audit; no tests were executed.

## CI and command lifecycle test-coverage audit (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records the workflow and test-coverage review in `docs/architecture/075-community-agent-ci-test-coverage-audit.md`.

The CI workflow `.github/workflows/ci.yml` runs on pushes to the working branch, provisions PostgreSQL 19, exports `DATABASE_URL`, then runs `npm ci`, typecheck, production build and `npm test` (`tsx --test src/*.test.ts)). The PostgreSQL Community Agent integration test is guarded by `skip: !DATABASE_URL`; the workflow supplies the variable, so it should not be skipped if the service setup succeeds. This does not prove that the test ran in the failed CI attempt.

The existing integration test covers enrollment recovery, owner isolation, credential rotation/revocation, one poll delivery, and selected ACK/result races. It does not yet directly cover the complete command lifecycle: rejection, terminal success/failure, duplicate ACK/result, illegal transitions, expiry, process-generation recovery, or lease redelivery. Several cancellation race assertions accept either winner without fully asserting final state and audit outcome; strengthen these to verify a single coherent persisted result.

Backend CI run #2542 for commit `5d1d247` completed with `failure`; the job log endpoint returned `404 BlobNotFound` and the job-steps endpoint returned no steps, so the failing step is unknown. A subsequent push for audit 075 created run #2544 (ID `50402494158`); it later completed with `failure`. Its `verify` job log also returned `404 BlobNotFound`, and no step details were available, so the cause remains unknown. Do not infer that a documentation commit caused the earlier failure. No workflow, runtime code, migration, database, or production service was changed by this audit.



## PostgreSQL concurrency audit (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records the source-level concurrency review in `docs/architecture/076-community-agent-postgres-concurrency-audit.md`.

The inspected Store methods use a common server-first locking pattern: lock the `community_servers` row, recheck the Agent credential where applicable, then lock/update command rows and append audit events. Poll, heartbeat, ACK/result, owner command creation, and credential revoke/rotate therefore serialize against each other for the same server. The cancellation helper relies on its callers already holding the parent server lock.

A throughput implication is confirmed: `pollCommand` takes the server row lock before its `LIMIT 1 FOR UPDATE SKIP LOCKED` command selection. Concurrent polls for one server therefore wait on the server row; SKIP LOCKED does not make the current same-server poll path parallel.

The inspected code does not establish a direct deadlock cycle among these listed methods, but this is not a proof across triggers, every repository writer, or future workers. Any expiry/recovery worker must preserve server-first locking; command-first claiming would invert the current order. Dedicated PostgreSQL tests are still needed for poll/poll, heartbeat-generation replacement races, expiry vs ACK/result, idempotent owner-command contention, multi-server independence, and worker interaction.

No runtime code, workflow, migration, schema, or database was changed. No local tests were run. Production deadlock behavior and database configuration are not verified.


## Idempotency and uncertain-outcome recovery audit (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records the source-level review in `docs/architecture/077-community-agent-idempotency-recovery-audit.md`.

The current branch has durable idempotency records for enrollment and credential rotation, and owner command creation stores a per-server idempotency key on the command. Enrollment is the only inspected operation with an explicit PostgreSQL test that simulates COMMIT succeeding while its acknowledgement is lost, then verifies that an exact retry recovers the original server and credential IDs. Rotation and owner-command tests do not establish equivalent lost-COMMIT coverage.

ACK and result retries are state-based: repeating the same state can return `duplicate`, but the inspected Store does not compare a persisted request fingerprint for optional reason/result metadata. Heartbeat repeats are rejected as stale sequence rather than replaying the original response. Revoke can be repeated and returns `already_revoked`, but does not reproduce the original cancellation count.

Critical current-branch gap: poll commits `queued → delivered` before returning the HTTP response. If that response is lost, later polls select only `queued` rows; the current branch has no delivery lease or redelivery path. If the Agent crashes between receipt, durable journaling, execution and result reporting, Backend cannot know whether the side effect occurred. The old branch's lease work is not present here and is at-least-once, not exactly-once.

Before release, define request-fingerprint semantics for ACK/result, add lost-COMMIT tests for rotation, owner command creation, ACK and result, and implement an Agent-side durable command journal with crash-point/reconciliation tests. Do not blindly requeue a command whose execution outcome may be unknown. Rate limiting currently runs before owner-command/rotation idempotency lookup, so an otherwise exact replay can receive 429 before reaching the recovery path; clients must preserve and retry the exact tuple, and the policy should be made explicit.

No runtime code, migration, schema, workflow, or database was changed. No tests were executed by this audit.


## Durable Agent command journal and crash-recovery audit (18 Dec 2026)

Backend branch `fix/community-agent-owner-api` records the source-level review in `docs/architecture/078-community-agent-durable-command-journal-crash-recovery-audit.md`. The Go package on `feature/community-agent-control-plane` is transport-only: its README and inspected files contain no secure credential persistence, command journal, process supervisor, executor, restart recovery or duplicate execution prevention. Its tests cover HTTP transport and validation, not persistence or crash recovery.

The proposed Agent contract requires a durable journal keyed by `commandId`, explicit child `communityServerId` scope, immutable payload hash, durable ACK/result outbox, per-child process generation and stable process identity. The Agent must persist a validated command before ACK accepted, persist execution intent before invoking the supervisor, and persist terminal results before sending them. Duplicate command IDs with conflicting payloads must be quarantined.

A journal alone cannot guarantee exactly-once process side effects because local storage and OS process execution are not one atomic transaction. Supported start/stop/restart operations should converge toward desired process state with phase tracking and restart reconciliation. If evidence cannot establish whether an operation occurred, preserve `execution_unknown`; do not blindly repeat it.

A critical transport gap remains: if poll commits delivery but its HTTP response is lost before the Agent receives or journals the command, the current owner API branch has no lease/redelivery path. The old feature branch's 30-second lease is at-least-once and retains the same command ID; it still requires Agent deduplication. The approved one-installation-per-VPS / many-child-server topology must be the basis of the eventual journal and protocol, not the old one-credential-per-server model.

No Agent or Backend runtime code, migration, schema, workflow, or database was changed by this audit. No tests were executed.


## Installation identity, secure storage and clone recovery audit (19 Dec 2026)

Backend branch `fix/community-agent-owner-api` now records source audit 079 in `docs/architecture/079-community-agent-installation-identity-secure-storage-recovery-audit.md`. The reviewed Go Agent package (`README.md`, `internal/protocol/client.go`, `internal/protocol/types.go`) is explicitly transport-only and non-deployable: it does not persist credentials, create or persist an installation identity, generate/manage an asymmetric key, install a service, recover state after reboot, or reset identity for cloned images. Its in-memory client holds a bearer credential; the old enrollment DTO sends only protocol version and pairing code and expects the Backend to return the credential.

The current Backend owner-API branch still authenticates a bearer credential directly to one `communityServerId`; enrollment creates one server and one credential and has no installation public-key registration or proof-of-possession verification. This does not implement the approved one-installation-per-VPS / many-child-server topology. The reviewed sources establish a contract gap, not physical-host uniqueness or production security.

The target contract remains: random persisted `installationId`; Agent-generated asymmetric key pair; protected private-key storage; Backend public-key binding to the owner established by pairing; proof of possession with replay-resistant, versioned canonical signing input; installation-scoped credential; explicit child `communityServerId` authorization on every operation. Installation ID alone is never authorization. Owner identity continues to come from Backend session/account state, not caller input.

Golden images must be unenrolled. A deliberate image-reset operation must remove identity, private key, credentials and enrolled journal before image reuse; ordinary reboot must never reset identity. A copied enrolled disk can duplicate software identity, so without trusted hardware/provider attestation the Backend cannot prove physical VPS uniqueness. Conflicting clone activity can be detected/fenced but is not proof of unique hardware. Local-state loss requires owner-authorized revoke/fence and fresh pairing; server records should remain intact, with child attachment handled as an explicit audited lifecycle.

No schema migration or runtime change was made. Migration history and actual target database ledgers remain unreconciled; no database was queried. No Go builds, tests, cryptographic interoperability tests, filesystem durability tests or live VPS checks were executed. Do not integrate the Manager UI or mark the Agent deployable until the identity, secure storage, PoP, clone-reset, recovery and multi-child authorization contracts are implemented and tested.

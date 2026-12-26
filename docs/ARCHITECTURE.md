# Server Manager architecture

## Purpose

A browser-based control panel for owners and administrators of Plague-Strike-Zombie community Dedicated Servers. The interface must work on desktop and mobile browsers.

## System components

1. **Manager browser UI** — presentation and owner-initiated requests only.
2. **Backend API** — authoritative identity, sessions, ownership, permissions, server registry, pairing challenges, command authorization, audit and telemetry.
3. **Community VPS Agent** — separate service on the server owner's VPS. It authenticates outbound to the Backend and performs only explicitly authorized operations.
4. **Dedicated Server** — the headless game-server process managed locally by the Agent.

This repository implements the browser frontend only. It does not implement the Backend, the Linux Agent runtime or the Dedicated Server process.

## Trust boundaries

- The browser is untrusted. It must never connect directly to a VPS Agent with privileged credentials.
- The Backend is authoritative for user identity, sessions, roles, server ownership and command authorization.
- The Agent must authenticate its server identity and validate command scope before execution.
- Secrets, private keys, long-lived Agent credentials and production credentials must never be committed to this repository or exposed through browser configuration.
- A successful browser request is not proof that a VPS command completed. The UI must display acknowledged command state and execution results from the Backend/Agent.
- The Manager must not send a browser-supplied owner/account ID as an authorization claim.

## Current frontend implementation

The current integration branch contains source for:

- Steam browser sign-in navigation and cookie-session confirmation through the Backend;
- in-memory CSRF token handling and session revocation;
- owner-scoped community-server listing with runtime response validation;
- owner editing of public directory listing settings;
- creation and display of short-lived, one-time Community Agent pairing codes.

These are frontend source integrations tracked in open Draft pull requests. They do not prove that the corresponding Backend routes are merged, deployed, configured or reachable. No live Steam round-trip, deployed API request, real VPS enrollment or production deployment is claimed.

## Pairing and enrollment flow

1. An authenticated owner requests a pairing challenge from the Backend through the Manager.
2. The Backend validates the owner session, request origin and CSRF token, applies rate limits, and returns a short-lived one-time `pszp_` pairing code.
3. The Manager displays the temporary code in the authenticated owner UI. It must not persist the code in browser storage, URLs, logs or analytics.
4. The Linux VPS Agent redeems the code directly with the Backend over HTTPS.
5. The Backend returns the durable `psza_` Agent credential directly to the Agent. The Manager must never receive or store that credential.
6. Expired, consumed or revoked pairing codes must be rejected by the Backend.

The pairing UI and Backend enrollment source are still tracked in separate Draft PRs. A source-level handler is not proof that a deployed service has mounted it or configured its database, session, CSRF and rate-limit dependencies.

## Not implemented by this frontend

The Manager does not currently implement:

- VPS Agent installation or runtime management;
- start, stop, restart or update command execution;
- live console or logs;
- player administration, admin management or bans;
- verified CPU/memory telemetry;
- production deployment or live integration validation.

Do not present these as available features until the Backend contract, authorization, idempotency, audit trail, Agent command lifecycle, timeout/error handling and tests exist and have been verified.

## Verification and deployment boundaries

- Keep the Manager API origin in the public build-time variable `VITE_PSZ_API_ORIGIN`; it is not a secret.
- The deployed Backend must explicitly allow the exact Manager origin for credentialed CORS.
- Proposed production domains are placeholders until registration, DNS, TLS, deployment and Backend allowlisting are verified.
- CI results apply only to their exact commit SHA. A workflow file or failed run before runner assignment is not a successful build.
- Do not claim production readiness without exact-SHA build/test evidence and the required deployed integration checks.
- Do not deploy, run production migrations, change production configuration or incur paid infrastructure without explicit approval.

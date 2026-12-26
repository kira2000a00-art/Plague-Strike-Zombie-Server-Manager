# AGENTS.md — Server Manager repository guidance

## Project identity

This repository contains the browser-based Plague-Strike-Zombie Server Manager for owners of community Dedicated Servers. It is a frontend application, not the game server, Backend, or VPS Agent.

The intended product is a responsive desktop/mobile control panel. Keep the interface operationally clear and restrained; do not add decorative game artwork or simulated operational data.

## Verified stack

- React 18
- TypeScript 5.7
- Vite 6
- Lucide React icons
- CSS
- Node.js 22 in the repository CI workflow; README currently states Node.js 20 or newer.
- ES modules; TypeScript strict mode is enabled.

Use the existing dependencies and conventions. Do not add a framework, state library, UI kit, test runner, or runtime dependency without a concrete need and review.

## Current repository structure

- `src/App.tsx`, `src/main.tsx`: application composition and entry point.
- `src/api/`: browser-to-Backend HTTP clients.
- `src/contracts/`: TypeScript API contracts.
- `src/components/`: UI components.
- `src/styles.css`: application styling.
- `docs/ARCHITECTURE.md`: high-level system architecture (must be kept consistent with implementation).
- `docs/BACKEND_INTEGRATION.md`: Backend integration boundary and deployment prerequisites.
- `docs/STEAM_LOGIN.md`: browser authentication flow notes.
- `docs/protocol/`: Community Agent HTTP protocol specification; a specification is not proof of a released Agent.
- `.env.example`: public build-time API origin example.
- `.github/workflows/ci.yml`: TypeScript/Vite build workflow.

Keep API transport/validation out of presentational components where practical. Keep shared API types in `src/contracts/`, not duplicated across components.

## System boundaries and authority

The system has four distinct parts:

1. **Manager browser UI** — presentation and owner-initiated requests only.
2. **Backend API** — authoritative identity, sessions, ownership, permissions, server registry, pairing challenges, command authorization, audit and telemetry.
3. **Community VPS Agent** — separate executable/service running on an owner's VPS; authenticates outbound to the Backend and performs only explicitly authorized operations.
4. **Community Dedicated Server** — local headless game-server process managed by the Agent.

This repository implements only the Manager frontend. Never implement VPS process supervision, privileged host operations, game-server lifecycle execution, or Agent credential storage in browser code.

The browser is untrusted:
- Never treat a browser-supplied owner/account/server identity as authorization.
- Never connect directly from the browser to a VPS Agent or expose an Agent management port.
- Never put Backend secrets, Agent credentials, pairing redemption credentials, private keys, or service credentials in this repository or a Vite `VITE_*` variable.
- Never claim that a request completed a VPS operation merely because the browser request succeeded. Display Backend/Agent acknowledged state and results.
- Do not invent server records, player counts, process state, heartbeat, CPU/memory, logs, or command results. Missing data stays unavailable.

The Backend remains authoritative. A frontend contract or API client does not prove that the corresponding Backend route is deployed or enabled.

## Browser authentication and API rules

- Use the configured exact HTTPS Backend origin from `VITE_PSZ_API_ORIGIN`; reject non-HTTPS URLs, credentials, paths, query strings, fragments, and other origin ambiguity.
- Browser cookie sessions use the Backend's Secure, HttpOnly session cookie. JavaScript must never read, copy, log, or persist the session cookie or raw session credential.
- Use Fetch `credentials: "include"` for cookie-authenticated calls and `cache: "no-store"` for session-sensitive operations.
- Obtain the CSRF token from the Backend session endpoint and keep it in application memory only. Send it in `x-psz-csrf` for cookie-authenticated state-changing requests.
- Never store session or CSRF credentials in localStorage, sessionStorage, URLs, analytics, or logs.
- Do not treat CORS success or preflight as authentication or authorization.
- Handle 401, 403, 409, 429, network failures, malformed JSON, and invalid response shapes explicitly. Do not retry state-changing requests blindly.
- Validate all untrusted JSON at runtime before using it as a typed contract.
- Keep owner-scoped community-server contracts separate from public directory records and official matchmaking server contracts.
- Never return or render Agent credential material in Manager API responses.

## Implemented frontend flows on the current integration branch

The current stacked development line includes source for:
- Steam browser sign-in navigation and cookie-session confirmation.
- In-memory CSRF token handling and sign-out.
- Owner-scoped community-server listing and runtime response validation.
- Owner-editable public listing settings.
- One-time Community Agent pairing-challenge creation and display.

These are source-level frontend integrations. They do not establish that the corresponding Backend changes are merged, deployed, configured, or reachable. Pairing code is a temporary secret: show it only in the authenticated owner flow, do not persist it, and do not send the long-lived Agent credential to the browser.

The following are not implemented by this Manager frontend and must not be represented as available features unless separately implemented and verified:
- VPS Agent runtime or installation management.
- Start/stop/restart/update execution.
- Live console, logs, admin management or bans.
- Verified CPU/memory telemetry.
- Production Steam authentication round-trip or production Backend integration.

Before adding a new privileged feature, define and review its Backend contract, authorization, CSRF/origin policy, idempotency, audit trail, Agent command lifecycle, timeout/error behavior, and tests. Do not bypass the Backend to reach the Agent.

## API and UI engineering

- Keep API origin handling centralized in the existing API layer.
- Use typed request/response contracts plus runtime validation for network data.
- Keep secrets out of error messages and diagnostic output; surface stable safe error codes/messages.
- Guard against stale asynchronous responses after logout, session changes, component unmount, or switching server identity.
- Make loading, empty, unavailable, stale, unauthorized, and error states distinct.
- Keep controls disabled when authorization or required server state is absent.
- Preserve keyboard access, semantic HTML, labels, focus visibility, and responsive behavior.
- Do not silently convert null/unknown backend values into plausible-looking defaults.
- Keep CSS consistent with the existing design system; avoid unrelated visual rewrites in functional changes.

## Commands and verification

From the repository root:

```bash
npm install --no-audit --no-fund
npm run build
```

The build script runs `tsc --noEmit && vite build`. The GitHub Actions workflow uses Node.js 22, installs dependencies with npm, and runs this build.

Current package scripts are `dev`, `build`, and `preview`. There is no test or lint script declared in the current `package.json`; do not claim tests or lint passed unless such tooling is added and actually run.

There is currently no committed package lockfile in the repository tree. Do not claim reproducible `npm ci` validation unless a lockfile is added and checked in. CI status must be checked against the exact commit SHA being discussed; a workflow definition alone is not a successful run.

## Environment and deployment

- `VITE_PSZ_API_ORIGIN` is a public browser build-time configuration value, not a secret.
- `.env.example` contains the placeholder API origin. Proposed production domains are not proof of domain registration, DNS, TLS, deployment, or Backend allowlisting.
- The deployed Backend must explicitly allow the exact Manager origin for credentialed CORS.
- Never add real credentials or production secrets to `.env.example`, source, commits, screenshots, or logs.
- Do not deploy, run production migrations, change production configuration, or incur paid infrastructure without explicit approval.

## Change management

- Inspect the current branch, base SHA, open PR dependencies, and exact source before editing.
- Preserve the existing stacked-PR dependency order. Do not retarget, merge, or close another PR as a side effect of a documentation or code change.
- Keep changes narrowly scoped and compilable. Do not combine unrelated UI redesigns, API changes, and infrastructure changes.
- Update the relevant architecture, Backend integration, protocol, and authentication docs when implementation changes their claims.
- Clearly distinguish implemented code, proposed protocol, source-level integration, verified CI, live integration, and production deployment.
- Do not copy Backend or Linux Agent implementation instructions into this repository. The Linux Agent has its own scoped guidance in the Backend repository.
- Do not claim a feature is production-ready without exact-SHA build/test evidence and the required deployed integration checks.

When changing this file, verify every instruction against the current repository and remove obsolete guidance rather than accumulating contradictory rules.


## Installation v2 compatibility boundary (2026-12-26 audit)

The current Manager integration line is still the v1 one-server-per-credential UI. Its source-level behavior is confirmed in:
- `src/components/CommunityAgentPairing.tsx` and `src/api/community-agent-pairing.ts`: owner submits one `serverLabel` to `POST /v1/community-agent/pairing-challenges`; the response is one short-lived pairing code.
- `src/contracts/community-server.ts` and `src/api/community-servers.ts`: owner list is a flat `PSCommunityServer[]`, each item keyed by `communityServerId`.
- `src/components/CommunityServerList.tsx` and `CommunityServerListingEditor.tsx`: cards and public-listing edits are scoped directly to one child server.
- `src/App.tsx`: the pairing form is rendered alongside the flat child-server list.

For Installation v2, do not simply rename `serverLabel` or add an `installationId` field to the existing v1 payload. The domain hierarchy changes:
1. Owner creates/selects an Installation using owner-session-authorized Backend routes.
2. Agent enrollment challenge binds to the Installation and enrollment attempt, not to a pre-created child server.
3. Agent enrollment authenticates one Installation. The browser never receives its credential or proof material.
4. Owner creates one or more child Community Server instances under that Installation using separate owner-authorized operations.
5. Manager displays Installations as parent resources and child servers as nested resources; process state, heartbeat, listing configuration and commands remain child-scoped.

Required Manager changes, only after the Backend v2 contract is frozen:
- Add typed Installation and InstallationChild contracts and strict runtime validators.
- Add owner-scoped Installation list/create/detail/revoke/credential-rotation clients as specified by the Backend.
- Replace the v1 pairing form's server-name semantics with Installation enrollment semantics; keep the old v1 flow separately versioned while v1 Agents remain supported.
- Add child creation, listing and lifecycle UI under the selected Installation. A child must not be implicitly created by consuming an Installation enrollment challenge.
- Keep per-child public listing editor and telemetry display attached to the child identity, not the Installation.
- Add explicit empty/loading/stale/revoked/error states at both Installation and child levels.
- Guard asynchronous list/detail/mutation responses against logout, switching Installation, stale child selection and component unmount.
- Do not expose Agent credential, private key, enrollment proof, request digest or idempotency secret in browser responses or storage.
- Use owner session + CSRF for all state-changing owner routes; do not accept owner IDs as request authority.
- Do not let Manager choose systemd unit names, executable paths, host filesystem paths or privileged Agent operations. Those are host/Agent implementation details.

Compatibility requirements:
- Keep existing `/v1` API clients and UI behavior isolated until the Backend defines a safe deprecation/retirement policy.
- Introduce separate `/v2` clients and contracts; never silently send v2 payloads to v1 routes.
- Treat 409 idempotency/membership conflicts, 401 session expiry, 403 authorization failure and 429 rate limiting distinctly.
- Do not retry non-idempotent owner mutations without a Backend-defined idempotency key.
- The Manager must not claim installation enrollment or child provisioning succeeded until the Backend confirms the durable result.

This section is an implementation constraint, not a v2 feature implementation. No Manager runtime or API contract files were changed by the audit.

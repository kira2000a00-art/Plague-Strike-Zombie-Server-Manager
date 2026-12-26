# Plague-Strike-Zombie Server Manager

A responsive browser control panel for owners of Plague-Strike-Zombie community Dedicated Servers.

## Current implementation status

The current integration branch contains frontend source for:

- Steam browser sign-in and confirmation of the Backend cookie session;
- owner-scoped community-server listing;
- editing public directory listing settings;
- creating and displaying short-lived, one-time VPS Agent pairing codes.

These are source-level integrations in open Draft pull requests. They do not prove that the corresponding Backend changes are merged, deployed, configured or reachable. No live Steam round-trip, production API integration, VPS enrollment or production deployment is claimed.

The Manager does not yet execute VPS lifecycle commands or provide live console, logs, player administration, bans, or verified CPU/memory telemetry. Metrics without an authoritative data source remain unavailable; the UI must not simulate operational data.

## Stack

- React 18
- TypeScript 5.7
- Vite 6
- Lucide React
- CSS
- Node.js 22 in GitHub Actions

## Local development

Requirements: Node.js 20 or newer.

```bash
npm install --no-audit --no-fund
npm run dev
```

Create a production build:

```bash
npm run build
```

The build runs TypeScript checking followed by the Vite production build.

## Architecture

- **Manager browser UI:** presentation and owner-initiated requests only.
- **Backend API:** authoritative identity, sessions, ownership, server registry, pairing challenges, command authorization, audit and telemetry.
- **Community VPS Agent:** separate service on an owner's VPS; authenticates outbound to the Backend and performs only authorized operations.
- **Dedicated Server:** headless game-server process managed locally by the Agent.

The browser must never connect directly to a VPS Agent or hold long-lived Agent credentials. The Agent redeems a temporary pairing code directly with the Backend; the Manager must never receive the durable Agent credential.

See [Backend integration boundary](docs/BACKEND_INTEGRATION.md), [architecture](docs/ARCHITECTURE.md), and [Community Agent protocol](docs/protocol/001-community-agent-http-v1.md).

## Configuration

Set `VITE_PSZ_API_ORIGIN` to the exact public HTTPS Backend origin at build time. The value is public browser configuration, not a secret. The Backend must separately allow the exact Manager origin for credentialed CORS.

The example domains in the integration documentation are placeholders, not verified registrations or deployments. Never commit production secrets or credentials.

## Constraints

- No decorative game artwork or simulated operational data.
- No Backend secrets, Agent credentials, private keys or service credentials in browser code or Vite `VITE_*` variables.
- The Backend is authoritative for identity, ownership and authorization.
- A successful browser request is not proof that a VPS operation completed.
- Do not deploy, run production migrations, change production configuration or incur paid infrastructure without explicit approval.

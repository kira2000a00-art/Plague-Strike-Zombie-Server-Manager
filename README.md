# Plague-Strike-Zombie Server Manager

A responsive web control panel for owners of Plague-Strike-Zombie community Dedicated Servers.

## Current status

Early frontend shell only. It does not connect to a Backend API or control a Dedicated Server yet. All server metrics are intentionally shown as unavailable rather than simulated.

## Stack

- React
- TypeScript
- Vite
- Lucide icons
- CSS

## Local development

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
```

## Planned architecture

- Browser UI: server management interface for desktop and mobile.
- Backend API: authentication, permissions, server registry and command authorization.
- VPS Server Agent: authenticated outbound connection to the Backend.
- Dedicated Server: headless game server process managed by the Agent.

The API contract and Agent protocol must be defined and reviewed before live controls are implemented.

## Constraints

- No decorative game artwork or screenshots in the control panel.
- No credentials or secrets committed to this repository.
- No GitHub Actions workflows are enabled in this initial commit.

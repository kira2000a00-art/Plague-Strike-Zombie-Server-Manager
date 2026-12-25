# Steam authentication in Server Manager

## Flow

1. The Manager reads the public Backend origin from `VITE_PSZ_API_ORIGIN`.
2. The user starts a top-level navigation to `GET /v1/auth/steam/openid/start`.
3. Backend creates a one-time PostgreSQL challenge and redirects the browser to Steam OpenID 2.0.
4. Steam returns to the Backend callback. Backend verifies the assertion, consumes the challenge and issues the existing HttpOnly `__Host-psz_session` cookie.
5. Backend redirects to the Manager with `steam_auth=success` or `steam_auth=failed`.
6. Manager removes that query parameter and calls `GET /v1/session/csrf` with `credentials: include`. A valid CSRF response confirms the cookie-backed session without exposing the session token to JavaScript.
7. Sign-out calls `POST /v1/session/revoke` with the CSRF token held only in React memory.

The Manager does not read, store or expose the Steam session token. It is never written to localStorage or sessionStorage.

## Required configuration

Manager build environment:

```env
VITE_PSZ_API_ORIGIN=https://api.plague-strike-zombie.com
```

Backend environment:

```env
PUBLIC_ORIGIN=https://api.plague-strike-zombie.com
STEAM_OPENID_MANAGER_ORIGIN=https://manager.plague-strike-zombie.com
ALLOWED_ORIGINS=https://manager.plague-strike-zombie.com
```

The Manager origin must be included exactly in Backend `ALLOWED_ORIGINS`. The proposed Manager and API hosts are sibling subdomains of `plague-strike-zombie.com`; this is required by the current Lax cookie session design so browser requests remain same-site. These are proposed hostnames, not evidence of domain registration or deployment.

## Backend dependency and current limits

- Backend Steam OpenID implementation: [PR #146](https://github.com/kira2000a00-art/Plague-Strike-Server/pull/146).
- The Backend branch must be deployed with migration 073 applied before a live login can work.
- This Manager change confirms a session through `GET /v1/session/csrf`; it does not yet load the owner community-server list.
- The owner-scoped `GET /v1/community-servers/owned` contract is tracked separately in this repository's PR #3 and requires its matching Backend implementation to be integrated.
- No live Steam round-trip, production deployment, or real domain verification has been performed.

## Security properties

- API origin must be an exact HTTPS origin.
- Browser requests use `credentials: include`.
- Session tokens remain in Secure, HttpOnly cookies.
- CSRF token is held in component memory only and sent only to the Backend sign-out endpoint.
- The Manager does not accept a Steam identity or account ID from query parameters as proof of authentication. The Backend session check is authoritative.

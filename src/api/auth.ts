const API_ORIGIN_VALUE = import.meta.env.VITE_PSZ_API_ORIGIN;

export function getApiOrigin(): URL {
  if (typeof API_ORIGIN_VALUE !== "string" || API_ORIGIN_VALUE.trim() === "") {
    throw new Error("VITE_PSZ_API_ORIGIN is not configured.");
  }
  let origin: URL;
  try { origin = new URL(API_ORIGIN_VALUE); }
  catch { throw new Error("VITE_PSZ_API_ORIGIN must be an absolute HTTPS origin."); }
  if (origin.protocol !== "https:" || origin.origin !== API_ORIGIN_VALUE ||
      origin.pathname !== "/" || origin.username || origin.password || origin.search || origin.hash) {
    throw new Error("VITE_PSZ_API_ORIGIN must be an exact HTTPS origin without a path.");
  }
  return origin;
}

export type SessionCheckResult =
  | { status: "authenticated"; csrfToken: string }
  | { status: "anonymous" | "unavailable"; csrfToken: null };

function isCsrfResponse(value: unknown): value is { csrfToken: string } {
  if (typeof value !== "object" || value === null) return false;
  const token = (value as Record<string, unknown>).csrfToken;
  return typeof token === "string" && /^[A-Za-z0-9_-]{32,512}$/.test(token);
}

export async function getSessionCsrf(fetcher: typeof fetch = fetch): Promise<SessionCheckResult> {
  let origin: URL;
  try { origin = getApiOrigin(); }
  catch { return { status: "unavailable", csrfToken: null }; }
  let response: Response;
  try {
    response = await fetcher(new URL("/v1/session/csrf", origin), {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json" },
    });
  } catch { return { status: "unavailable", csrfToken: null }; }
  if (response.status === 401) return { status: "anonymous", csrfToken: null };
  if (!response.ok) return { status: "unavailable", csrfToken: null };
  let payload: unknown;
  try { payload = await response.json(); }
  catch { return { status: "unavailable", csrfToken: null }; }
  return isCsrfResponse(payload)
    ? { status: "authenticated", csrfToken: payload.csrfToken }
    : { status: "unavailable", csrfToken: null };
}

export function startSteamLogin(): void {
  const origin = getApiOrigin();
  window.location.assign(new URL("/v1/auth/steam/openid/start", origin).href);
}

export async function revokeSession(csrfToken: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (!/^[A-Za-z0-9_-]{32,512}$/.test(csrfToken)) {
    throw new TypeError("A valid in-memory CSRF token is required.");
  }
  const origin = getApiOrigin();
  const response = await fetcher(new URL("/v1/session/revoke", origin), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { accept: "application/json", "x-psz-csrf": csrfToken },
  });
  if (!response.ok) {
    throw new Error(response.status === 401
      ? "The session has expired. Reload the Manager to check sign-in state."
      : `Backend sign-out failed (HTTP ${response.status}).`);
  }
}

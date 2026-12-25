import { CommunityServerApiError } from "./community-servers";

export interface CommunityAgentPairingChallenge {
  challengeId: string;
  pairingCode: string;
  expiresAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isChallenge(value: unknown): value is CommunityAgentPairingChallenge {
  if (!isRecord(value)) return false;
  return typeof value.challengeId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.challengeId) &&
    typeof value.pairingCode === "string" &&
    /^pszp_[A-Za-z0-9_-]{43}$/.test(value.pairingCode) &&
    typeof value.expiresAt === "string" &&
    Number.isFinite(Date.parse(value.expiresAt));
}

/** Creates a one-time pairing challenge for the authenticated owner session. */
export async function createCommunityAgentPairingChallenge(
  apiOrigin: string,
  serverLabel: string,
  csrfToken: string,
  fetcher: typeof fetch = fetch,
): Promise<CommunityAgentPairingChallenge> {
  let origin: URL;
  try { origin = new URL(apiOrigin); }
  catch { throw new TypeError("Community Agent API origin must be an absolute HTTPS URL."); }
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new TypeError("Community Agent API origin must be an exact HTTPS origin.");
  }
  if (!/^[A-Za-z0-9_-]{32,512}$/.test(csrfToken)) {
    throw new TypeError("A valid in-memory CSRF token is required.");
  }
  const label = serverLabel.trim();
  if (!label || label.length > 80 || /[\\u0000-\\u001f\\u007f]/.test(label)) {
    throw new TypeError("Server name must contain 1–80 printable characters.");
  }

  const response = await fetcher(new URL("/v1/community-agent/pairing-challenges", origin), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-psz-csrf": csrfToken,
    },
    body: JSON.stringify({ serverLabel: label }),
  });

  let payload: unknown;
  try { payload = await response.json(); }
  catch {
    throw new CommunityServerApiError("Community Agent API returned invalid JSON.", response.status, null);
  }
  if (!response.ok) {
    const errorCode = isRecord(payload) && typeof payload.error === "string" ? payload.error : null;
    throw new CommunityServerApiError(
      errorCode ?? `Community Agent pairing failed (HTTP ${response.status}).`,
      response.status,
      errorCode,
    );
  }
  if (!isChallenge(payload)) {
    throw new CommunityServerApiError(
      "Community Agent API returned an invalid pairing challenge.",
      response.status,
      "INVALID_RESPONSE",
    );
  }
  return payload;
}

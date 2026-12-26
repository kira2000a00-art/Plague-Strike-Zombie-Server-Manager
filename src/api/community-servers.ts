import type {
  PSCommunityServer,
  PSCommunityServerListResponse,
  PSCommunityServerPublicListing,
  PSCommunityServerProcessState,
  PSCommunityServerRegion,
} from "../contracts/community-server";

export class CommunityServerApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errorCode: string | null,
  ) {
    super(message);
    this.name = "CommunityServerApiError";
  }
}

const REGIONS = new Set<PSCommunityServerRegion>([
  "europe",
  "north_america",
  "south_america",
  "asia",
  "oceania",
  "middle_east",
  "africa",
  "unknown",
]);

const PROCESS_STATES = new Set<PSCommunityServerProcessState>([
  "stopped",
  "starting",
  "running",
  "stopping",
  "failed",
  "unknown",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableInteger(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value));
}

function isCommunityServer(value: unknown): value is PSCommunityServer {
  if (!isRecord(value) || !isRecord(value.publicListing)) return false;
  const listing = value.publicListing;

  return typeof value.communityServerId === "string" &&
    typeof value.name === "string" &&
    typeof value.createdAt === "string" &&
    isNullableString(value.revokedAt) &&
    isNullableString(value.agentVersion) &&
    typeof value.serverProcessState === "string" &&
    PROCESS_STATES.has(value.serverProcessState as PSCommunityServerProcessState) &&
    isNullableString(value.serverBuild) &&
    isNullableString(value.currentMap) &&
    isNullableString(value.currentMode) &&
    isNullableInteger(value.playerCount) &&
    isNullableString(value.lastSeenAt) &&
    typeof value.heartbeatFresh === "boolean" &&
    typeof value.agentCredentialActive === "boolean" &&
    typeof listing.enabled === "boolean" &&
    isNullableString(listing.address) &&
    isNullableInteger(listing.gamePort) &&
    isNullableInteger(listing.queryPort) &&
    isNullableInteger(listing.maxPlayers) &&
    typeof listing.region === "string" &&
    REGIONS.has(listing.region as PSCommunityServerRegion) &&
    typeof listing.passwordProtected === "boolean" &&
    Array.isArray(listing.tags) &&
    listing.tags.every((tag): tag is string => typeof tag === "string");
}

function isListResponse(value: unknown): value is PSCommunityServerListResponse {
  return isRecord(value) &&
    Array.isArray(value.servers) &&
    value.servers.every(isCommunityServer);
}

/**
 * Reads the authenticated owner's community-server list.
 *
 * Browser cookie sessions are sent with credentials: "include" by default.
 * The caller remains responsible for using the Backend's approved origin and
 * for supplying any required authorization headers (for non-cookie clients).
 * This module never reads, stores or infers credentials.
 */
export async function getOwnedCommunityServers(
  apiOrigin: string,
  requestInit: RequestInit = {},
  fetcher: typeof fetch = fetch,
): Promise<PSCommunityServer[]> {
  let origin: URL;
  try {
    origin = new URL(apiOrigin);
  } catch {
    throw new TypeError("Community Server API origin must be an absolute HTTPS URL.");
  }

  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new TypeError("Community Server API origin must be an exact HTTPS origin.");
  }

  const headers = new Headers(requestInit.headers);
  if (!headers.has("accept")) headers.set("accept", "application/json");

  const response = await fetcher(new URL("/v1/community-servers/owned", origin), {
    ...requestInit,
    method: "GET",
    credentials: requestInit.credentials ?? "include",
    headers,
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CommunityServerApiError(
      "Community Server API returned an invalid JSON response.",
      response.status,
      null,
    );
  }

  if (!response.ok) {
    const errorCode = isRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : null;
    throw new CommunityServerApiError(
      errorCode ?? `Community Server API request failed (HTTP ${response.status}).`,
      response.status,
      errorCode,
    );
  }

  if (!isListResponse(payload)) {
    throw new CommunityServerApiError(
      "Community Server API response does not match PSCommunityServerListResponse.",
      response.status,
      "INVALID_RESPONSE",
    );
  }

  return payload.servers;
}

/**
 * Updates public directory settings for one server owned by the current session.
 * Cookie sessions must include the Backend-issued x-psz-csrf header.
 */
export async function updateCommunityServerListing(
  apiOrigin: string,
  communityServerId: string,
  listing: PSCommunityServerPublicListing,
  requestInit: RequestInit = {},
  fetcher: typeof fetch = fetch,
): Promise<void> {
  let origin: URL;
  try {
    origin = new URL(apiOrigin);
  } catch {
    throw new TypeError("Community Server API origin must be an absolute HTTPS URL.");
  }
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new TypeError("Community Server API origin must be an exact HTTPS origin.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(communityServerId)) {
    throw new TypeError("Community Server ID is invalid.");
  }

  const headers = new Headers(requestInit.headers);
  headers.set("accept", "application/json");
  headers.set("content-type", "application/json");
  const response = await fetcher(
    new URL(`/v1/community-servers/${communityServerId}/listing`, origin),
    {
      ...requestInit,
      method: "PUT",
      credentials: requestInit.credentials ?? "include",
      headers,
      body: JSON.stringify(listing),
    },
  );

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CommunityServerApiError(
      "Community Server API returned an invalid JSON response.",
      response.status,
      null,
    );
  }
  if (!response.ok) {
    const errorCode = isRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : null;
    throw new CommunityServerApiError(
      errorCode ?? `Community Server API request failed (HTTP ${response.status}).`,
      response.status,
      errorCode,
    );
  }
  if (!isRecord(payload) || payload.updated !== true) {
    throw new CommunityServerApiError(
      "Community Server API did not confirm the listing update.",
      response.status,
      "INVALID_RESPONSE",
    );
  }
}

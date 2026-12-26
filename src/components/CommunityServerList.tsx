import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, RefreshCw, Server, ShieldAlert } from "lucide-react";
import { getOwnedCommunityServers, CommunityServerApiError } from "../api/community-servers";
import type { PSCommunityServer } from "../contracts/community-server";
import { CommunityServerListingEditor } from "./CommunityServerListingEditor";
import { getApiOrigin } from "../api/auth";

type LoadState = "loading" | "ready" | "unauthenticated" | "unavailable";

function formatDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function processLabel(server: PSCommunityServer): string {
  if (server.revokedAt) return "Access revoked";
  return server.serverProcessState.replaceAll("_", " ");
}

function statusClass(server: PSCommunityServer): string {
  if (server.revokedAt || !server.agentCredentialActive) return "server-state server-state-muted";
  if (server.serverProcessState === "running" && server.heartbeatFresh) return "server-state server-state-online";
  if (server.serverProcessState === "failed") return "server-state server-state-error";
  return "server-state server-state-pending";
}

export function CommunityServerList({ authenticated, csrfToken }: { authenticated: boolean; csrfToken: string | null }) {
  const [servers, setServers] = useState<PSCommunityServer[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestSequence = useRef(0);

  const load = useCallback(async (manual = false) => {
    const requestId = ++requestSequence.current;
    if (!authenticated || !csrfToken) {
      setServers([]);
      setState("unauthenticated");
      setRefreshing(false);
      setError(null);
      return;
    }

    if (manual) setRefreshing(true);
    else {
      setRefreshing(false);
      setState("loading");
    }
    setError(null);

    try {
      const origin = getApiOrigin();
      const result = await getOwnedCommunityServers(origin.origin, {
        headers: { "x-psz-csrf": csrfToken },
      });
      if (requestId !== requestSequence.current) return;
      setServers(result);
      setState("ready");
    } catch (cause) {
      if (requestId !== requestSequence.current) return;
      if (cause instanceof CommunityServerApiError && cause.status === 401) {
        setServers([]);
        setState("unauthenticated");
        setError("Your Backend session has expired. Sign in with Steam again.");
      } else {
        setState("unavailable");
        setError(cause instanceof Error ? cause.message : "Could not load community servers.");
      }
    } finally {
      if (requestId === requestSequence.current) setRefreshing(false);
    }
  }, [authenticated, csrfToken]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!authenticated || !csrfToken) {
    return (
      <section className="server-panel community-server-panel">
        <div className="panel-heading">
          <div><h2>Dedicated servers</h2><p>Servers registered to your account</p></div>
        </div>
        <div className="empty-state">
          <div className="empty-icon"><Server size={23} /></div>
          <strong>Sign in to view your servers</strong>
          <p>Your owner-scoped server list is available after Steam authentication.</p>
          <span className="empty-hint">OWNER ACCOUNT REQUIRED</span>
        </div>
      </section>
    );
  }

  return (
    <section className="server-panel community-server-panel">
      <div className="panel-heading">
        <div>
          <h2>Dedicated servers</h2>
          <p>{state === "ready" ? `${servers.length} registered server${servers.length === 1 ? "" : "s"}` : "Servers registered to your account"}</p>
        </div>
        <button className="secondary-button" type="button" onClick={() => void load(true)} disabled={refreshing || state === "loading"}>
          <RefreshCw size={15} className={refreshing ? "refresh-spinning" : ""} />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {state === "loading" ? (
        <div className="server-list-message"><Activity size={18} /> Loading your community servers…</div>
      ) : error ? (
        <div className="server-list-message server-list-error" role="alert">
          <ShieldAlert size={18} />
          <span>{error}</span>
          <button className="text-button" type="button" onClick={() => void load(true)}>Retry</button>
        </div>
      ) : state === "ready" && servers.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Server size={23} /></div>
          <strong>No community servers registered</strong>
          <p>When a VPS Agent is paired with this account, its server will appear here.</p>
          <span className="empty-hint">OWNER SERVER REGISTRY · EMPTY</span>
        </div>
      ) : (
        <div className="community-server-list">
          {servers.map((server) => (
            <article className="community-server-card" key={server.communityServerId}>
              <div className="community-server-main">
                <div className="community-server-icon"><Server size={19} /></div>
                <div className="community-server-title">
                  <strong>{server.name}</strong>
                  <span>{server.communityServerId}</span>
                </div>
                <span className={statusClass(server)}>
                  <i />
                  {processLabel(server)}
                </span>
              </div>
              <div className="community-server-details">
                <div><span>ADDRESS</span><strong>{server.publicListing.address
                  ? `${server.publicListing.address}${server.publicListing.gamePort ? `:${server.publicListing.gamePort}` : ""}`
                  : "Not configured"}</strong></div>
                <div><span>PLAYERS</span><strong>{server.playerCount === null ? "—" : server.playerCount}</strong></div>
                <div><span>MAP</span><strong>{server.currentMap ?? "—"}</strong></div>
                <div><span>REGION</span><strong>{server.publicListing.region.replaceAll("_", " ")}</strong></div>
                <div><span>LAST HEARTBEAT</span><strong>{formatDate(server.lastSeenAt)}</strong></div>
                <div><span>AGENT</span><strong>{server.agentVersion ?? "Unknown"}</strong></div>
              </div>
              <div className="community-server-footer">
                <span className={server.heartbeatFresh ? "heartbeat-fresh" : "heartbeat-stale"}>
                  <i /> {server.heartbeatFresh ? "Heartbeat fresh" : "Heartbeat stale"}
                </span>
                <span>{server.agentCredentialActive ? "Agent credential active" : "Agent credential inactive"}</span>
                {server.revokedAt && <span>Revoked {formatDate(server.revokedAt)}</span>}
              </div>
              <CommunityServerListingEditor
                server={server}
                csrfToken={csrfToken}
                onSaved={() => void load(true)}
              />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

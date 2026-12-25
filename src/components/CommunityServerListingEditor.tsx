import { useEffect, useState, type FormEvent } from "react";
import { updateCommunityServerListing, CommunityServerApiError } from "../api/community-servers";
import { getApiOrigin } from "../api/auth";
import type { PSCommunityServer, PSCommunityServerRegion } from "../contracts/community-server";

const REGIONS: Array<{ value: PSCommunityServerRegion; label: string }> = [
  { value: "europe", label: "Europe" },
  { value: "north_america", label: "North America" },
  { value: "south_america", label: "South America" },
  { value: "asia", label: "Asia" },
  { value: "oceania", label: "Oceania" },
  { value: "middle_east", label: "Middle East" },
  { value: "africa", label: "Africa" },
  { value: "unknown", label: "Unknown" },
];

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

export function CommunityServerListingEditor({
  server,
  csrfToken,
  onSaved,
}: {
  server: PSCommunityServer;
  csrfToken: string;
  onSaved: () => void;
}) {
  const listing = server.publicListing;
  const [enabled, setEnabled] = useState(listing.enabled);
  const [address, setAddress] = useState(listing.address ?? "");
  const [gamePort, setGamePort] = useState(listing.gamePort?.toString() ?? "");
  const [queryPort, setQueryPort] = useState(listing.queryPort?.toString() ?? "");
  const [maxPlayers, setMaxPlayers] = useState(listing.maxPlayers?.toString() ?? "");
  const [region, setRegion] = useState<PSCommunityServerRegion>(listing.region);
  const [passwordProtected, setPasswordProtected] = useState(listing.passwordProtected);
  const [tags, setTags] = useState(listing.tags.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setEnabled(listing.enabled);
    setAddress(listing.address ?? "");
    setGamePort(listing.gamePort?.toString() ?? "");
    setQueryPort(listing.queryPort?.toString() ?? "");
    setMaxPlayers(listing.maxPlayers?.toString() ?? "");
    setRegion(listing.region);
    setPasswordProtected(listing.passwordProtected);
    setTags(listing.tags.join(", "));
  }, [server.communityServerId, listing.enabled, listing.address, listing.gamePort,
    listing.queryPort, listing.maxPlayers, listing.region, listing.passwordProtected, listing.tags]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const gamePortValue = numberOrNull(gamePort);
      const queryPortValue = numberOrNull(queryPort);
      const maxPlayersValue = numberOrNull(maxPlayers);
      const tagValues = tags.split(",").map(value => value.trim()).filter(Boolean);
      if ([gamePortValue, queryPortValue, maxPlayersValue].some(value => typeof value === "number" && !Number.isSafeInteger(value))) {
        throw new Error("Ports and player limit must be whole numbers.");
      }
      if (tagValues.length > 32 || tagValues.some(tag => !/^[A-Za-z0-9_-]{1,24}$/.test(tag))) {
        throw new Error("Use up to 32 tags; each tag may contain 1–24 letters, numbers, underscores or hyphens.");
      }
      await updateCommunityServerListing(
        getApiOrigin().origin,
        server.communityServerId,
        {
          enabled,
          address: address.trim() || null,
          gamePort: gamePortValue,
          queryPort: queryPortValue,
          maxPlayers: maxPlayersValue,
          region,
          passwordProtected,
          tags: tagValues,
        },
        { headers: { "x-psz-csrf": csrfToken } },
      );
      setSaved(true);
      onSaved();
    } catch (cause) {
      setError(cause instanceof CommunityServerApiError
        ? cause.errorCode ?? cause.message
        : cause instanceof Error ? cause.message : "Could not save listing settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="community-listing-editor">
      <summary>Public listing settings</summary>
      <form className="community-listing-form" onSubmit={submit}>
        <label className="listing-toggle">
          <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
          <span>Show this server in the public directory</span>
        </label>
        <div className="listing-form-grid">
          <label>Public address
            <input value={address} onChange={event => setAddress(event.target.value)} placeholder="game.example.com" maxLength={253} />
          </label>
          <label>Game port
            <input type="number" min="1" max="65535" step="1" value={gamePort} onChange={event => setGamePort(event.target.value)} placeholder="27015" />
          </label>
          <label>Query port
            <input type="number" min="1" max="65535" step="1" value={queryPort} onChange={event => setQueryPort(event.target.value)} placeholder="Optional" />
          </label>
          <label>Maximum players
            <input type="number" min="1" max="512" step="1" value={maxPlayers} onChange={event => setMaxPlayers(event.target.value)} placeholder="32" />
          </label>
          <label>Region
            <select value={region} onChange={event => setRegion(event.target.value as PSCommunityServerRegion)}>
              {REGIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label>Tags (comma-separated)
            <input value={tags} onChange={event => setTags(event.target.value)} placeholder="containment, community" />
          </label>
        </div>
        <label className="listing-toggle">
          <input type="checkbox" checked={passwordProtected} onChange={event => setPasswordProtected(event.target.checked)} />
          <span>Server requires a password</span>
        </label>
        {enabled && <p className="listing-hint">A public address, game port and player limit are required before publishing.</p>}
        {error && <p className="listing-error" role="alert">{error}</p>}
        {saved && <p className="listing-saved" role="status">Listing settings saved.</p>}
        <button className="secondary-button listing-save" type="submit" disabled={saving || Boolean(server.revokedAt)}>
          {saving ? "Saving…" : "Save listing settings"}
        </button>
      </form>
    </details>
  );
}

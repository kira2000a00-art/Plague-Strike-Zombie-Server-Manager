import { useEffect, useState, type FormEvent } from "react";
import { Copy, KeyRound, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { createCommunityAgentPairingChallenge, type CommunityAgentPairingChallenge } from "../api/community-agent-pairing";
import { CommunityServerApiError } from "../api/community-servers";
import { getApiOrigin } from "../api/auth";

function formatExpiry(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function CommunityAgentPairing({ csrfToken }: { csrfToken: string }) {
  const [serverLabel, setServerLabel] = useState("");
  const [challenge, setChallenge] = useState<CommunityAgentPairingChallenge | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!challenge) return;
    const remaining = Date.parse(challenge.expiresAt) - Date.now();
    if (remaining <= 0) {
      setChallenge(null);
      setCopyStatus("The pairing code expired. Generate a new one.");
      return;
    }
    const timeout = window.setTimeout(() => {
      setChallenge(null);
      setCopyStatus("The pairing code expired. Generate a new one.");
    }, remaining);
    return () => window.clearTimeout(timeout);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    setCopyStatus(null);
    setChallenge(null);
    try {
      const result = await createCommunityAgentPairingChallenge(
        getApiOrigin().origin,
        serverLabel,
        csrfToken,
      );
      setChallenge(result);
    } catch (cause) {
      setError(cause instanceof CommunityServerApiError
        ? cause.errorCode ?? cause.message
        : cause instanceof Error ? cause.message : "Could not create a pairing code.");
    } finally {
      setCreating(false);
    }
  }

  async function copyCode() {
    if (!challenge) return;
    try {
      await navigator.clipboard.writeText(challenge.pairingCode);
      setCopyStatus("Pairing code copied.");
    } catch {
      setCopyStatus("Clipboard access is unavailable. Select and copy the code manually.");
    }
  }

  return (
    <section className="server-panel agent-pairing-panel">
      <div className="panel-heading">
        <div>
          <h2>Register a VPS Agent</h2>
          <p>Create a one-time code to connect a dedicated server to this owner account.</p>
        </div>
        <span className="pairing-security-label"><ShieldCheck size={14} /> OWNER AUTHORIZED</span>
      </div>

      <form className="agent-pairing-form" onSubmit={submit}>
        <label>
          Server name
          <input
            value={serverLabel}
            onChange={event => setServerLabel(event.target.value)}
            maxLength={80}
            required
            placeholder="e.g. EU Community #1"
            autoComplete="off"
          />
        </label>
        <button className="primary-button" type="submit" disabled={creating || !serverLabel.trim()}>
          {creating ? <RefreshCw size={15} className="refresh-spinning" /> : <KeyRound size={15} />}
          {creating ? "Creating code…" : challenge ? "Generate new code" : "Generate pairing code"}
        </button>
      </form>

      {error && <p className="listing-error" role="alert">{error}</p>}

      {challenge && (
        <div className="pairing-result" aria-live="polite">
          <div className="pairing-result-heading"><Server size={16} /> Pairing code created</div>
          <p>Enter this code in the Plague-Strike-Zombie VPS Agent setup. It is a temporary enrollment secret; do not share it publicly.</p>
          <div className="pairing-code-row">
            <code>{challenge.pairingCode}</code>
            <button className="secondary-button" type="button" onClick={() => void copyCode()}>
              <Copy size={14} /> Copy
            </button>
          </div>
          <div className="pairing-expiry">Expires: {formatExpiry(challenge.expiresAt)}</div>
          {copyStatus && <p className="pairing-copy-status" role="status">{copyStatus}</p>}
          <p className="pairing-note">The Agent exchanges this code directly with the Backend. Its long-lived credential is returned to the Agent, not to this Manager page.</p>
        </div>
      )}
      {!challenge && copyStatus && <p className="pairing-copy-status" role="status">{copyStatus}</p>}
    </section>
  );
}

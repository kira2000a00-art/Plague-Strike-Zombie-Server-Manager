import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { getSessionCsrf, revokeSession, startSteamLogin, type SessionCheckResult } from "../api/auth";

export function SteamAuthControl({ onSessionChange }: { onSessionChange?: (authenticated: boolean, csrfToken: string | null) => void }) {
  const [session, setSession] = useState<SessionCheckResult>({ status: "unavailable", csrfToken: null });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const result = params.get("steam_auth");
    if (params.has("steam_auth")) {
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    }

    getSessionCsrf().then((next) => {
      if (!active) return;
      setSession(next);
      onSessionChange?.(next.status === "authenticated", next.status === "authenticated" ? next.csrfToken : null);
      if (result === "success" && next.status === "authenticated") {
        setMessage("Steam account connected.");
      } else if (result === "success") {
        setMessage("Steam returned, but the Backend session could not be confirmed.");
      } else if (result === "failed") {
        setMessage("Steam sign-in was not completed. Try again.");
      }
    });
    return () => { active = false; };
  }, []);

  function signIn() {
    setBusy(true);
    setMessage(null);
    try { startSteamLogin(); }
    catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "Steam sign-in could not be started.");
    }
  }

  async function signOut() {
    if (session.status !== "authenticated") return;
    setBusy(true);
    setMessage(null);
    try {
      await revokeSession(session.csrfToken);
      setSession({ status: "anonymous", csrfToken: null });
      onSessionChange?.(false, null);
      setMessage("Session revoked.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign-out failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-control">
      {session.status === "authenticated" ? (
        <button className="auth-button auth-button-muted" type="button" onClick={signOut} disabled={busy}>
          <LogOut size={15} /> {busy ? "Signing out…" : "Sign out"}
        </button>
      ) : (
        <button className="auth-button" type="button" onClick={signIn} disabled={busy}>
          <span className="steam-mark" aria-hidden="true">S</span>
          {busy ? "Opening Steam…" : "Sign in with Steam"}
        </button>
      )}
      {message && <span className="auth-status" role="status" aria-live="polite">{message}</span>}
      {session.status === "authenticated" && <span className="auth-session-label">SESSION ACTIVE</span>}
    </div>
  );
}

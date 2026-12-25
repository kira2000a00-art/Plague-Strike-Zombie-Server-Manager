import { useState } from "react";
import type { ReactNode } from "react";
import { SteamAuthControl } from "./components/SteamAuthControl";
import { CommunityServerList } from "./components/CommunityServerList";
import { CommunityAgentPairing } from "./components/CommunityAgentPairing";
import {
  Activity,
  Ban,
  ChevronDown,
  CircleHelp,
  Command,
  Cpu,
  FileText,
  Gamepad2,
  HardDrive,
  LayoutDashboard,
  Menu,
  Radio,
  Settings,
  Shield,
  Terminal,
  Users,
  X,
} from "lucide-react";

type Section = "overview" | "players" | "admins" | "bans" | "console" | "logs" | "settings";

const navigation: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "players", label: "Players", icon: Users },
  { id: "admins", label: "Administrators", icon: Shield },
  { id: "bans", label: "Bans", icon: Ban },
  { id: "console", label: "Console", icon: Terminal },
  { id: "logs", label: "Logs", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

function App() {
  const [section, setSection] = useState<Section>("overview");
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionCsrfToken, setSessionCsrfToken] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentSection = navigation.find((item) => item.id === section);
  const SectionIcon = currentSection?.icon ?? LayoutDashboard;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Command size={21} strokeWidth={2.2} /></div>
          <div className="brand-copy">
            <strong>PLAGUE-STRIKE</strong>
            <span>SERVER MANAGER</span>
          </div>
          <button className="icon-button mobile-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <button className="server-switcher">
          <span className="server-switcher-icon"><HardDrive size={17} /></span>
          <span className="server-switcher-copy"><strong>Community servers</strong><small>Server directory</small></span>
          <ChevronDown size={16} className="muted-icon" />
        </button>

        <div className="nav-label">MANAGEMENT</div>
        <nav className="navigation" aria-label="Server management">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${section === id ? "active" : ""}`}
              onClick={() => { setSection(id); setMobileMenuOpen(false); }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === "players" && <span className="nav-count">—</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="connection-indicator"><span className={`connection-dot ${authenticated ? "connection-dot-online" : ""}`} /> {authenticated ? "Owner session active" : "Backend not connected"}</div>
          <div className="sidebar-version">SERVER MANAGER <span>0.1.0</span></div>
        </div>
      </aside>

      {mobileMenuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu">
            <Menu size={21} />
          </button>
          <div className="breadcrumb"><span>SERVER MANAGER</span><b>/</b><strong>{currentSection?.label ?? "Overview"}</strong></div>
          <div className="topbar-right">
            <span className="environment-tag"><span /> CONTROL PANEL</span>
            <button className="help-button" aria-label="Help"><CircleHelp size={18} /></button>
            <SteamAuthControl onSessionChange={(active, token) => { setAuthenticated(active); setSessionCsrfToken(token); }} />
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">COMMUNITY INFRASTRUCTURE</div>
              <h1>{currentSection?.label ?? "Overview"}</h1>
              <p>Manage your Plague-Strike-Zombie dedicated servers.</p>
            </div>
            <div className={`heading-status ${authenticated ? "heading-status-online" : ""}`}><span className="status-dot" /> {authenticated ? "OWNER SESSION ACTIVE" : "NOT CONNECTED"}</div>
          </div>

          {section === "overview" ? (
            <>
              <section className="notice-panel">
                <div className="notice-icon"><Radio size={19} /></div>
                <div className="notice-copy">
                  <strong>{authenticated ? "Steam owner session is active" : "Backend connection is not configured"}</strong>
                  <p>{authenticated ? "Your account is authenticated. The Manager is loading your owner-scoped community server records from the Backend." : "Sign in with Steam to establish an owner session and load your registered community servers."}</p>
                </div>
                <span className="notice-tag">SETUP REQUIRED</span>
              </section>

              <div className="section-title-row">
                <div><h2>Server overview</h2><p>Live status will appear when a server is connected.</p></div>
                <button className="secondary-button" disabled><Activity size={16} /> Refresh</button>
              </div>

              <section className="metrics-grid">
                <Metric icon={<Radio size={18} />} label="SERVER STATUS" value="—" detail="No server selected" />
                <Metric icon={<Users size={18} />} label="PLAYERS ONLINE" value="—" detail="Waiting for connection" />
                <Metric icon={<Gamepad2 size={18} />} label="CURRENT MAP" value="—" detail="No live data" />
                <Metric icon={<Cpu size={18} />} label="CPU / MEMORY" value="—" detail="No agent telemetry" />
              </section>

              <CommunityServerList authenticated={authenticated} csrfToken={sessionCsrfToken} />
              {authenticated && sessionCsrfToken && <CommunityAgentPairing csrfToken={sessionCsrfToken} />}    </section>

              <section className="lower-grid">
                <div className="info-panel">
                  <div className="panel-heading compact"><div><h2>Recent activity</h2><p>Latest server events</p></div></div>
                  <div className="activity-empty"><Activity size={17} /><span>No activity to display</span></div>
                </div>
                <div className="info-panel">
                  <div className="panel-heading compact"><div><h2>Quick access</h2><p>Common management areas</p></div></div>
                  <div className="quick-links">
                    <button onClick={() => setSection("players")}><Users size={17} /> Player list <span>→</span></button>
                    <button onClick={() => setSection("console")}><Terminal size={17} /> Server console <span>→</span></button>
                    <button onClick={() => setSection("settings")}><Settings size={17} /> Server settings <span>→</span></button>
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className="server-panel section-placeholder">
              <div className="empty-state">
                <div className="empty-icon"><SectionIcon size={23} /></div>
                <strong>{currentSection?.label}</strong>
                <p>This management section will be implemented after the server connection and data contracts are defined.</p>
                <span className="empty-hint">BACKEND INTEGRATION REQUIRED</span>
              </div>
            </section>
          )}

          <footer className="page-footer">
            <span>PLAGUE-STRIKE-ZOMBIE</span>
            <span>DEDICATED SERVER MANAGEMENT</span>
            <span>0.1.0 · EARLY DEVELOPMENT</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

function Metric({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return (
    <article className="metric-card">
      <div className="metric-top"><span className="metric-icon">{icon}</span><span>{label}</span></div>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

export default App;

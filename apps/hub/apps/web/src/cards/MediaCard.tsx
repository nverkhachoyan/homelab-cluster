import type { JellyfinSession, MediaStatus } from "@hub/shared";
import { Film, Play, RefreshCw, Tv } from "lucide-react";
import { api } from "../api";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import { useAction } from "../hooks/useAction";
import { usePolling } from "../hooks/usePolling";

function RealDebridStat({ realDebrid }: { realDebrid?: MediaStatus["realDebrid"] }) {
  return (
    <div className="stat-box">
      <span className="stat-label">Real-Debrid</span>
      {realDebrid?.online ? (
        <>
          <strong className="stat-value accent">{realDebrid.premiumDaysLeft ?? "?"}d left</strong>
          <span className="stat-sub">
            {realDebrid.username} · {realDebrid.accountType}
          </span>
        </>
      ) : (
        <strong className="stat-value dim">
          {!realDebrid ? "—" : realDebrid.configured ? "Offline" : "Not configured"}
        </strong>
      )}
    </div>
  );
}

function SessionItem({ session }: { session: JellyfinSession }) {
  return (
    <div className="session-item">
      <div className="session-top">
        <div>
          <div className="session-title">
            <Play size={12} /> {session.title}
          </div>
          {session.subtitle && <div className="session-sub">{session.subtitle}</div>}
        </div>
        <Badge tone={session.playMethod === "Transcode" ? "warn" : "ok"}>
          {session.isPaused ? "Paused" : session.playMethod}
        </Badge>
      </div>
      <div className="session-meta">
        <span>
          {session.user} · {session.device}
        </span>
        <span>{session.progressPercent}%</span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${session.progressPercent}%` }} />
      </div>
    </div>
  );
}

export function MediaCard() {
  const { data, error } = usePolling(api.getMedia, 15_000);
  const { busy, run } = useAction();
  const jellyfin = data?.jellyfin;
  const sessions = jellyfin?.activeSessions ?? [];

  const scan = () =>
    run(async () => {
      await api.triggerScan();
      return "Jellyfin library scan triggered";
    }, "Scan failed");

  return (
    <Card
      icon={Tv}
      title="Media & Real-Debrid"
      error={error ?? jellyfin?.error}
      action={
        jellyfin?.online && (
          <button type="button" className="btn-secondary" onClick={() => void scan()} disabled={busy}>
            <RefreshCw size={13} className={busy ? "spin" : ""} />
            Scan Library
          </button>
        )
      }
    >
      <div className="stats-row">
        <RealDebridStat realDebrid={data?.realDebrid} />
        <div className="stat-box">
          <span className="stat-label">Movies</span>
          <strong className="stat-value">{jellyfin?.online ? jellyfin.movieCount : "—"}</strong>
          <span className="stat-sub">Jellyfin</span>
        </div>
        <div className="stat-box">
          <span className="stat-label">Shows</span>
          <strong className="stat-value">{jellyfin?.online ? jellyfin.seriesCount : "—"}</strong>
          <span className="stat-sub">{jellyfin?.episodeCount ?? 0} eps</span>
        </div>
      </div>

      <div className="subsection">
        <div className="sub-label">
          <Film size={13} />
          Now Playing ({sessions.length})
        </div>
        {sessions.length > 0 ? (
          <div className="session-list">
            {sessions.map((session) => (
              <SessionItem key={session.id} session={session} />
            ))}
          </div>
        ) : (
          <p className="empty">No active Jellyfin streams right now.</p>
        )}
      </div>
    </Card>
  );
}

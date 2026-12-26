import { Film, Play, RefreshCw, Tv } from "lucide-react";
import { Badge, Card, pluginApi, Tile, useAction, usePolling, type PluginUi } from "../../web/sdk";
import type { JellyfinSession, MediaStatus, RealDebridStatus } from "./types.js";

const api = pluginApi("media");
const getStatus = () => api.get<MediaStatus>("status");

function RealDebridStat({ realDebrid }: { realDebrid: RealDebridStatus }) {
  return (
    <div className="stat-box">
      <span className="stat-label">Real-Debrid</span>
      {realDebrid.online ? (
        <>
          <strong className="stat-value accent">{realDebrid.premiumDaysLeft ?? "?"}d left</strong>
          <span className="stat-sub">
            {realDebrid.username} · {realDebrid.accountType}
          </span>
        </>
      ) : (
        <strong className="stat-value dim">Offline</strong>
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

function MediaCard() {
  const { data, error } = usePolling(getStatus, 15_000);
  const { busy, run } = useAction();
  const jellyfin = data?.jellyfin;
  const sessions = jellyfin?.activeSessions ?? [];

  const scan = () =>
    run(async () => {
      await api.post("scan");
      return "Jellyfin library scan triggered";
    }, "Scan failed");

  return (
    <Card
      icon={Tv}
      title="Media"
      error={error ?? jellyfin?.error}
      action={
        jellyfin?.online && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void scan()}
            disabled={busy}
          >
            <RefreshCw size={13} className={busy ? "spin" : ""} />
            Scan library
          </button>
        )
      }
    >
      <div className="stats-row">
        {data?.realDebrid && <RealDebridStat realDebrid={data.realDebrid} />}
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
          Now playing ({sessions.length})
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

function MediaTile() {
  const { data } = usePolling(getStatus, 15_000);
  const jellyfin = data?.jellyfin;
  const playing = jellyfin?.activeSessions.length ?? 0;
  return (
    <Tile
      icon={Tv}
      label="Media"
      value={
        !jellyfin ? "—" : !jellyfin.online ? "Offline" : playing ? `${playing} playing` : "Idle"
      }
      detail={jellyfin?.online && `${jellyfin.movieCount} movies · ${jellyfin.seriesCount} shows`}
      tone={jellyfin && !jellyfin.online ? "err" : playing ? "accent" : undefined}
    />
  );
}

export default {
  icon: Tv,
  section: "media",
  cards: [MediaCard],
  tiles: [MediaTile],
} satisfies PluginUi;
